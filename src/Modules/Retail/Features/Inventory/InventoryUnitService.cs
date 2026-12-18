using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Inventory units: stock listing (cost/serial masking) and idempotent goods receipt from a purchase draft.
/// Receiving creates the stock items the store sells (a used piece is its own item, new pieces form a lot).
/// </summary>
public sealed class InventoryUnitService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private const int MaxReceiptLines = 200;

    public async Task<IReadOnlyList<UnitView>> ListUnitsAsync(string? status, Guid? productId, bool includeCosts = true, bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.Units.AsNoTracking().Include(unit => unit.StockItem).AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) { var value = status.Trim(); query = query.Where(unit => unit.Status == value); }
        if (productId is not null) query = query.Where(unit => unit.ProductId == productId);
        return (await query.OrderByDescending(unit => unit.ReceivedAtUtc).Take(500).ToListAsync(cancellationToken))
            .Select(unit => MapUnit(unit, includeCosts, includeSerials)).ToList();
    }

    public async Task<ReceiptResult> ReceiveAsync(ReceiveRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        if (request.Lines.Count is < 1 or > MaxReceiptLines)
            throw new RetailException(400, $"A receipt needs between 1 and {MaxReceiptLines} lines.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var existing = await db.Receipts.AsNoTracking().SingleOrDefaultAsync(
                receipt => receipt.PurchaseId == request.PurchaseId, cancellationToken);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (existing is not null)
            {
                var existingItems = await db.StockItems.AsNoTracking().Include(item => item.Units)
                    .Where(item => item.Units.Any(unit => unit.ReceiptId == existing.Id))
                    .OrderBy(item => item.Code.Length).ThenBy(item => item.Code).ToListAsync(cancellationToken);
                return new ReceiptResult(existing.Id, existingItems.Select(item => StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials)).ToList(), CreatedNow: false);
            }
            var receipt = new PurchaseReceipt
            {
                Id = Guid.CreateVersion7(),
                PurchaseId = request.PurchaseId,
                ReceivedByUserAccountId = actorId,
                ReceivedAtUtc = now,
                Notes = request.Notes?.Trim()
            };
            db.Receipts.Add(receipt);
            var seenSerials = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var line in request.Lines)
            {
                var sn = line.SerialNumber?.Trim();
                if (!string.IsNullOrEmpty(sn) && !seenSerials.Add(sn))
                    throw new RetailException(400, $"Duplicate serial number '{sn}' in receipt.");
            }
            var items = new List<StockItem>();
            var newLots = new Dictionary<string, StockItem>(StringComparer.Ordinal);
            foreach (var line in request.Lines)
            {
                var lotKey = StockItemRules.NewLotSignature(line);
                if (lotKey is not null && newLots.TryGetValue(lotKey, out var existingLot))
                {
                    await StockItemFactory.AppendUnitsToNewLotAsync(db, existingLot, line, request.Source, receipt.Id, now, cancellationToken);
                    continue;
                }
                var created = await StockItemFactory.CreateAsync(db, line, request.Source, receipt.Id, now, cancellationToken);
                if (lotKey is not null && created.Count == 1) newLots[lotKey] = created[0];
                items.AddRange(created);
            }
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new ReceiptResult(receipt.Id, items.Select(item => StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials)).ToList(), CreatedNow: true);
        }
        catch
        {
            await transaction.RollbackQuietlyAsync();
            throw;
        }
    }

    public async Task<bool> HasReceiptForPurchaseAsync(Guid purchaseId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Receipts.AsNoTracking().AnyAsync(r => r.PurchaseId == purchaseId, cancellationToken);
    }

    /// <summary>Compensating rollback for a freshly-created receipt when a cross-module purchase receipt fails downstream.</summary>
    public async Task RollbackUnreceivedReceiptAsync(Guid receiptId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var receipt = await db.Receipts.SingleOrDefaultAsync(r => r.Id == receiptId, cancellationToken);
            if (receipt is null) return;
            var units = await db.Units.Where(u => u.ReceiptId == receiptId).ToListAsync(cancellationToken);
            if (units.Any(u => u.Status != UnitStatus.Available || u.AssemblyId != null))
                throw new RetailException(409, "Cannot roll back a receipt whose units are already in use.");
            var itemIds = units.Select(u => u.StockItemId).Distinct().ToList();
            db.Units.RemoveRange(units);
            await db.SaveChangesAsync(cancellationToken);
            if (itemIds.Count > 0)
            {
                var emptyItems = await db.StockItems
                    .Where(item => itemIds.Contains(item.Id) && !db.Units.Any(u => u.StockItemId == item.Id))
                    .ToListAsync(cancellationToken);
                db.StockItems.RemoveRange(emptyItems);
            }
            db.Receipts.Remove(receipt);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    internal static UnitView MapUnit(InventoryUnit unit, bool includeCosts, bool includeSerials) => new(unit.Id, unit.StockItemId,
        unit.StockItem.Code, unit.ProductId, unit.Name, unit.Condition, unit.InspectionCondition,
        includeSerials ? unit.SerialNumber : null, includeCosts ? unit.SourceName : null, includeCosts ? unit.SourceType : null,
        includeCosts ? unit.PurchaseKind : null, includeCosts ? unit.PurchaseDate : null,
        includeCosts ? unit.AcquisitionCost : null, includeCosts ? unit.PartnerPercentOverride : null, includeCosts ? unit.PartnerId : null,
        unit.Status, unit.AssemblyId, unit.ReceivedAtUtc, unit.RowVersion, unit.ExcludedFromStockValue);
}
