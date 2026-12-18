using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

public sealed record SupplierReturnCreateCommand(Guid SellerId, string SellerName, Guid? PurchaseId, string? PurchaseCode,
    Guid? UnitId, string? ItemCode, string? ItemName, string? SerialNumber, string? Category, string? Settlement,
    decimal RefundAmount, Guid? RefundAccountId, string? Reason, string? Notes);

/// <summary>
/// Supplier purchase returns: marks a store unit as Returned (when linked), posts an incoming refund to a money account
/// (when settled as RefundToAccount), and records the return history. Deductions from purchase remaining balance are
/// coordinated in Host via <c>SupplierReturnCoordinator</c>.
/// </summary>
public sealed class SupplierReturnService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    public async Task<IReadOnlyList<SupplierReturnView>> ListAsync(Guid? sellerId = null, string? category = null, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.SupplierReturns.AsNoTracking().AsQueryable();
        if (sellerId is Guid sid) query = query.Where(item => item.SellerId == sid);
        if (!string.IsNullOrWhiteSpace(category)) { var cat = category.Trim(); query = query.Where(item => item.Category == cat); }
        return (await query.OrderByDescending(item => item.CreatedAtUtc).Take(300).ToListAsync(cancellationToken)).Select(item => Map(item, includeSerials)).ToList();
    }

    /// <summary>Lists store units eligible to be returned to a supplier (Available or Scrapped; PendingInspection must be inspected first).</summary>
    public async Task<IReadOnlyList<SupplierReturnUnitCandidate>> ListReturnableUnitsAsync(Guid? purchaseId = null, string? search = null, bool includeCosts = false, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        Guid? receiptId = null;
        if (purchaseId is Guid pid)
        {
            receiptId = await db.Receipts.AsNoTracking()
                .Where(r => r.PurchaseId == pid)
                .Select(r => (Guid?)r.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (receiptId is null) return [];
        }

        var query = db.Units.AsNoTracking().Include(u => u.StockItem)
            .Where(u => u.Status == UnitStatus.Available || u.Status == UnitStatus.Scrapped);
        if (receiptId is Guid rid) query = query.Where(u => u.ReceiptId == rid);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = LikePattern.Contains(search.Trim());
            query = query.Where(u => EF.Functions.ILike(u.Name, pattern, LikePattern.Escape)
                || EF.Functions.ILike(u.StockItem.Code, pattern, LikePattern.Escape)
                || (includeSerials && EF.Functions.ILike(u.SerialNumber ?? "", pattern, LikePattern.Escape))
                || EF.Functions.ILike(u.SourceName ?? "", pattern, LikePattern.Escape));
        }

        var units = await query.OrderByDescending(u => u.ReceivedAtUtc).Take(30).ToListAsync(cancellationToken);
        if (units.Count == 0) return [];
        var receiptIds = units.Select(u => u.ReceiptId).OfType<Guid>().Distinct().ToList();
        var receiptPurchases = receiptIds.Count == 0
            ? new Dictionary<Guid, Guid>()
            : await db.Receipts.AsNoTracking().Where(r => receiptIds.Contains(r.Id))
                .ToDictionaryAsync(r => r.Id, r => r.PurchaseId, cancellationToken);

        return units.Select(u => new SupplierReturnUnitCandidate(
            u.Id, u.StockItem.Code, u.Name, u.Condition, includeSerials ? u.SerialNumber : null,
            includeCosts ? u.AcquisitionCost : 0m, u.Status,
            u.ReceiptId is Guid r && receiptPurchases.TryGetValue(r, out var p) ? p : null)).ToList();
    }

    public async Task<SupplierReturnView> CreateAsync(SupplierReturnCreateCommand command, Guid actorId, bool includeSerials = true, CancellationToken cancellationToken = default) =>
        (await CreateTrackedAsync(command, actorId, includeSerials, cancellationToken)).View;

    /// <summary>Creates a supplier return while locking the target inventory unit and returning its prior status for cross-module compensation.</summary>
    public async Task<(SupplierReturnView View, string? PreviousUnitStatus)> CreateTrackedAsync(SupplierReturnCreateCommand command, Guid actorId,
        bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(command.Reason))
            throw new RetailException(400, "A return reason is required.");
        var category = ReturnService.ValidateCategory(command.Category) ?? ReturnCategory.Damaged;
        var settlement = ValidateSettlement(command.Settlement);
        var refund = decimal.Round(command.RefundAmount, 2);
        if (refund < 0)
            throw new RetailException(400, "The refund amount cannot be negative.");
        if (settlement == SupplierReturnSettlement.RefundToAccount && refund <= 0)
            throw new RetailException(400, "A cash/account refund must be greater than zero.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            string? itemCode = OrderRules.Optional(command.ItemCode, 64, "Item code");
            string? itemName = OrderRules.Optional(command.ItemName, 255, "Item name");
            string? serial = OrderRules.Optional(command.SerialNumber, 128, "Serial number");
            Guid? purchaseId = command.PurchaseId;
            string? previousUnitStatus = null;

            if (command.UnitId is Guid unitId)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {unitId} FOR UPDATE", cancellationToken);
                var unit = await db.Units.Include(u => u.StockItem).SingleOrDefaultAsync(u => u.Id == unitId, cancellationToken)
                    ?? throw new RetailException(404, "The inventory unit was not found.");
                if (unit.Status == UnitStatus.PendingInspection
                    || await db.OrderReturns.AnyAsync(r => r.UnitId == unitId && r.Status == ReturnStatus.PendingInspection, cancellationToken))
                    throw new RetailException(409, "This unit is pending customer return inspection and cannot be returned to a supplier yet.");
                if (unit.Status is not (UnitStatus.Available or UnitStatus.Scrapped))
                    throw new RetailException(409, "Only an available or scrapped unit can be returned to a supplier.");
                if (unit.ReceiptId is Guid receiptId)
                {
                    var unitPurchaseId = await db.Receipts.AsNoTracking()
                        .Where(r => r.Id == receiptId)
                        .Select(r => (Guid?)r.PurchaseId)
                        .FirstOrDefaultAsync(cancellationToken);
                    if (purchaseId is Guid requestedPurchaseId && unitPurchaseId is Guid upid && requestedPurchaseId != upid)
                        throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");
                    purchaseId ??= unitPurchaseId;
                }
                previousUnitStatus = unit.Status;
                unit.Status = UnitStatus.Returned;
                unit.AssemblyId = null;
                unit.RowVersion++;
                itemCode ??= unit.StockItem.Code;
                itemName ??= unit.Name;
                serial ??= unit.SerialNumber;
            }

            if (string.IsNullOrWhiteSpace(itemName))
                throw new RetailException(400, "Select a unit or enter an item name.");

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var entity = new SupplierReturn
            {
                Id = Guid.CreateVersion7(),
                SellerId = command.SellerId,
                SellerName = command.SellerName.Trim(),
                PurchaseId = purchaseId,
                PurchaseCode = OrderRules.Optional(command.PurchaseCode, 32, "Purchase code"),
                UnitId = command.UnitId,
                ItemCode = itemCode,
                ItemName = itemName,
                SerialNumber = serial,
                Category = category,
                Settlement = settlement,
                RefundAmount = refund,
                RefundAccountId = null,
                Reason = command.Reason.Trim(),
                Notes = OrderRules.Optional(command.Notes, 500, "Notes"),
                CreatedByUserAccountId = actorId,
                CreatedAtUtc = now
            };

            if (settlement == SupplierReturnSettlement.RefundToAccount && refund > 0)
            {
                var reference = entity.PurchaseCode ?? entity.ItemCode ?? entity.SellerName;
                var accountId = await MoneyLedger.PostInAsync(db, command.RefundAccountId, MoneyAccountKind.Cash,
                    new MoneyEntry(MoneySource.SupplierRefund, entity.Id, refund, reference, entity.Reason,
                        BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
                entity.RefundAccountId = accountId;
            }

            db.SupplierReturns.Add(entity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (Map(entity, includeSerials), previousUnitStatus);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Compensating rollback if a cross-module purchase deduction fails after the supplier return was recorded.</summary>
    public async Task CompensateFailedDeductionAsync(Guid returnId, string? previousUnitStatus, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var entity = await db.SupplierReturns.SingleOrDefaultAsync(r => r.Id == returnId, cancellationToken);
            if (entity is null) return;
            if (entity.UnitId is Guid unitId)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {unitId} FOR UPDATE", cancellationToken);
                var unit = await db.Units.SingleOrDefaultAsync(u => u.Id == unitId, cancellationToken);
                if (unit is not null && unit.Status == UnitStatus.Returned)
                {
                    unit.Status = previousUnitStatus ?? UnitStatus.Available;
                    unit.RowVersion++;
                }
            }
            db.SupplierReturns.Remove(entity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static string ValidateSettlement(string? settlement)
    {
        if (string.IsNullOrWhiteSpace(settlement)) return SupplierReturnSettlement.RefundToAccount;
        var trimmed = settlement.Trim();
        return trimmed is SupplierReturnSettlement.DeductFromOwed or SupplierReturnSettlement.RefundToAccount or SupplierReturnSettlement.CreditNote
            ? trimmed
            : throw new RetailException(400, "Settlement must be DeductFromOwed, RefundToAccount, or CreditNote.");
    }

    private static SupplierReturnView Map(SupplierReturn e, bool includeSerials = true) => new(e.Id, e.SellerId, e.SellerName, e.PurchaseId,
        e.PurchaseCode, e.UnitId, e.ItemCode, e.ItemName, includeSerials ? e.SerialNumber : null, e.Category, e.Settlement, e.RefundAmount,
        e.RefundAccountId, e.Reason, e.Notes, e.CreatedByUserAccountId, e.CreatedAtUtc);
}
