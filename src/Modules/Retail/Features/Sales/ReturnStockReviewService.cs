using System.Diagnostics.CodeAnalysis;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

public sealed class ReturnStockReviewService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public async Task<PagedResult<ReturnStockReviewEntry>> ListAsync(int page, int pageSize, CancellationToken cancellationToken = default)
    {
        (page, pageSize) = PageRequest.Of(page, pageSize);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = from entry in ReviewableReturns(db)
                    join unit in db.Units.AsNoTracking() on entry.UnitId equals unit.Id
                    where unit.Status == UnitStatus.AwaitingStockReview && unit.Condition == StockCondition.New
                        && unit.InspectionCondition == entry.InspectionCondition && unit.AssemblyId == null
                    orderby entry.InspectedAtUtc descending, entry.Id descending
                    select new ReturnStockReviewEntry(entry.Id, entry.RowVersion, unit.Id, unit.StockItem.ModelName,
                        unit.StockItem.Code, entry.InspectionCondition!, entry.InspectedAtUtc!.Value);
        var total = await query.CountAsync(cancellationToken);
        IReadOnlyList<ReturnStockReviewEntry> items = (long)(page - 1) * pageSize >= total
            ? []
            : await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
        return new PagedResult<ReturnStockReviewEntry>(items, page, pageSize, total);
    }

    public async Task<ReturnRelistOptions> GetOptionsAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var entry = await db.OrderReturns.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw ReturnNotFound();
        var unit = await db.Units.AsNoTracking().Include(item => item.StockItem)
            .SingleOrDefaultAsync(item => item.Id == entry.UnitId, cancellationToken);
        if (!await ReviewableReturns(db).AnyAsync(item => item.Id == id, cancellationToken) || !CanRelist(unit, entry))
            throw NoLongerAvailable();
        var source = unit.StockItem;
        var matches = await MatchingUsedItems(db, source).AsNoTracking().OrderByDescending(item => item.CreatedAtUtc).ThenBy(item => item.Id)
            .Take(50).Select(item => new ReturnRelistTemplate(item.Id, item.Code, item.Condition, item.ModelName, item.RowVersion, item.Price))
            .ToListAsync(cancellationToken);
        return new ReturnRelistOptions(id, entry.RowVersion,
            new ReturnRelistTemplate(source.Id, source.Code, source.Condition, source.ModelName, source.RowVersion, source.Price), matches);
    }

    public async Task<ReturnRelistResult> RelistAsync(Guid id, ReturnRelistRequest request, Guid actorId,
        CancellationToken cancellationToken = default)
    {
        var price = ReturnRules.ValidateRelistPrice(request.Price);
        if (request.TemplateStockItemId == Guid.Empty || request.TemplateRowVersion <= 0)
            throw new RetailException(400, "Choose a stock item for the returned unit.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM order_returns WHERE id = {id} FOR UPDATE", cancellationToken);
        var entry = await db.OrderReturns.SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw ReturnNotFound();
        if (entry.RowVersion != request.RowVersion) throw new RetailException(409, "The return was changed by another user.");
        if (!await ReviewableReturns(db).AnyAsync(item => item.Id == id, cancellationToken)) throw NoLongerAvailable();

        var orderId = entry.OrderId!.Value;
        var unitId = entry.UnitId!.Value;
        await db.LockOrderAsync(orderId, cancellationToken);
        // A complete build sale can retain its assembly link after inspection disassembles the build.
        var linkedAssemblyId = await db.AssemblyUnits.Where(link => link.UnitId == unitId)
            .Select(link => (Guid?)link.AssemblyId).SingleOrDefaultAsync(cancellationToken);
        if (linkedAssemblyId is Guid assemblyId)
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM assemblies WHERE id = {assemblyId} FOR UPDATE", cancellationToken);
        var sourceId = await db.Units.Where(item => item.Id == unitId).Select(item => (Guid?)item.StockItemId)
            .SingleOrDefaultAsync(cancellationToken) ?? throw NoLongerAvailable();
        Guid[] stockIds = [sourceId, request.TemplateStockItemId];
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT id FROM stock_items WHERE id = ANY({stockIds}) ORDER BY id FOR UPDATE", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {unitId} FOR UPDATE", cancellationToken);

        var unit = await db.Units.Include(item => item.StockItem).SingleOrDefaultAsync(item => item.Id == unitId, cancellationToken);
        if (!CanRelist(unit, entry) || unit.StockItemId != sourceId) throw NoLongerAvailable();
        var assemblyLink = await db.AssemblyUnits.Include(link => link.Assembly)
            .SingleOrDefaultAsync(link => link.UnitId == unitId, cancellationToken);
        if (assemblyLink is not null && (assemblyLink.AssemblyId != linkedAssemblyId
            || assemblyLink.Assembly.Status != AssemblyStatus.Disassembled)) throw NoLongerAvailable();
        var source = unit.StockItem;
        var template = request.TemplateStockItemId == source.Id ? source : await MatchingUsedItems(db, source)
            .SingleOrDefaultAsync(item => item.Id == request.TemplateStockItemId, cancellationToken)
            ?? throw new RetailException(409, "The stock item does not match the returned unit.");
        if (template.RowVersion != request.TemplateRowVersion)
            throw new RetailException(409, "The item was changed by another user.");
        if (template.Id != source.Id && template.Price != price)
            throw new RetailException(409, "Confirm the matching item's current price or choose a separate listing price.");

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        if (assemblyLink is not null)
        {
            assemblyLink.Assembly.UpdatedAtUtc = now;
            assemblyLink.Assembly.RowVersion++;
            db.AssemblyUnits.Remove(assemblyLink);
        }
        var listing = new StockItem
        {
            Id = Guid.CreateVersion7(),
            Code = await db.NextCodeAsync(CodeSequence.StockItem, PublicCode.StockItem, cancellationToken),
            Condition = StockCondition.Used,
            CategoryId = source.CategoryId,
            BrandId = source.BrandId,
            ProductId = unit.ProductId,
            ModelName = template.ModelName,
            ModelKey = template.ModelKey,
            Price = price,
            IsHidden = true,
            ExcludedFromStockValue = source.ExcludedFromStockValue,
            Specs = new Dictionary<string, string>(source.Specs),
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        await StockItemSlugs.AssignAsync(db, listing, cancellationToken);
        db.StockItems.Add(listing);
        unit.StockItem = listing;
        unit.Condition = StockCondition.Used;
        unit.Status = UnitStatus.Available;
        unit.RowVersion++;
        db.OrderEvents.Add(new OrderEvent
        {
            Id = Guid.CreateVersion7(), OrderId = orderId, EventType = "Return:Relisted",
            Notes = FormattableString.Invariant($"{id} · {unit.Id} · {source.Code} → {listing.Code} · {price:0.00}"),
            ActorUserAccountId = actorId, CreatedAtUtc = now
        });
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { throw NoLongerAvailable(); }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            throw new RetailException(409, "Stock changed while the returned unit was being listed. Refresh and try again.");
        }
        await transaction.CommitAsync(cancellationToken);
        return new ReturnRelistResult(id, unit.Id, listing.Id, listing.Code, listing.Price);
    }

    private static IQueryable<OrderReturn> ReviewableReturns(RetailDbContext db) => db.OrderReturns.AsNoTracking().Where(entry =>
        entry.Status == ReturnStatus.Inspected && (entry.InspectionCondition == "Used" || entry.InspectionCondition == "Open Box")
        && entry.InspectedAtUtc != null && entry.OrderId != null && entry.OrderItemId != null && entry.UnitId != null
        && db.OrderItemComponents.Any(component => component.OrderItemId == entry.OrderItemId && component.UnitId == entry.UnitId
            && component.OrderItem.OrderId == entry.OrderId));

    private static bool CanRelist([NotNullWhen(true)] InventoryUnit? unit, OrderReturn entry) => unit is
        { Status: UnitStatus.AwaitingStockReview, Condition: StockCondition.New, AssemblyId: null }
        && unit.InspectionCondition == entry.InspectionCondition;

    private static IQueryable<StockItem> MatchingUsedItems(RetailDbContext db, StockItem source) => db.StockItems.Where(item =>
        item.Condition == StockCondition.Used && item.ModelKey == source.ModelKey && item.ProductId == source.ProductId
        && item.CategoryId == source.CategoryId && item.BrandId == source.BrandId);

    private static RetailException ReturnNotFound() => new(404, "Return was not found.");
    private static RetailException NoLongerAvailable() => new(409, "The returned unit is no longer awaiting stock review.");
}
