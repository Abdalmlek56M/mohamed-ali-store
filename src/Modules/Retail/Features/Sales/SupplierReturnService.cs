using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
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
    private static readonly IReadOnlyList<string> EmptyRedacted = [];
    private static readonly IReadOnlyList<string> TotalsCostRedacted =
        ["totalAmount", "refundToAccountTotal", "deductFromOwedTotal", "creditNoteTotal"];

    public async Task<IReadOnlyList<SupplierReturnView>> ListAsync(Guid? sellerId = null, string? category = null,
        bool includeSerials = false, CancellationToken cancellationToken = default, bool includeCosts = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.SupplierReturns.AsNoTracking().AsQueryable();
        if (sellerId is Guid sid) query = query.Where(item => item.SellerId == sid);
        if (!string.IsNullOrWhiteSpace(category)) { var cat = category.Trim(); query = query.Where(item => item.Category == cat); }
        return (await query.OrderByDescending(item => item.CreatedAtUtc).Take(300).ToListAsync(cancellationToken))
            .Select(item => Map(item, includeCosts, includeSerials)).ToList();
    }

    /// <summary>Server-paginated supplier returns plus full-history per-settlement totals over all matching records (never capped at 300).</summary>
    public async Task<SupplierReturnPageView> ListPagedAsync(SupplierReturnQuery query, bool includeCosts = true, bool includeSerials = false,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var filtered = ApplyFilters(db.SupplierReturns.AsNoTracking(), query);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);
        var totals = await ComputeTotalsAsync(filtered, includeCosts, cancellationToken);
        var rows = await filtered
            .OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(cancellationToken);
        return new SupplierReturnPageView(rows.Select(item => Map(item, includeCosts, includeSerials)).ToList(),
            page, pageSize, totals.TotalCount, totals);
    }

    /// <summary>Full-history supplier return totals separated by settlement type (never capped at 300).</summary>
    public async Task<SupplierReturnTotalsView> GetTotalsAsync(Guid? sellerId = null, Guid? purchaseId = null,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.SupplierReturns.AsNoTracking().AsQueryable();
        if (sellerId is Guid sid) query = query.Where(item => item.SellerId == sid);
        if (purchaseId is Guid pid) query = query.Where(item => item.PurchaseId == pid);
        return await ComputeTotalsAsync(query, includeCosts, cancellationToken);
    }

    /// <summary>Lists store units eligible to be returned to a supplier (Available or Scrapped; PendingInspection must be inspected first).</summary>
    public async Task<IReadOnlyList<SupplierReturnUnitCandidate>> ListReturnableUnitsAsync(Guid? purchaseId = null, string? search = null,
        bool includeCosts = false, bool includeSerials = false, CancellationToken cancellationToken = default,
        IReadOnlyCollection<Guid>? allowedPurchaseIds = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        List<Guid>? receiptIdsFilter = null;
        if (allowedPurchaseIds is not null)
        {
            if (allowedPurchaseIds.Count == 0) return [];
            if (purchaseId is Guid requestedPid && !allowedPurchaseIds.Contains(requestedPid)) return [];
            var scopedPurchaseIds = purchaseId is Guid pid ? new List<Guid> { pid } : allowedPurchaseIds.Distinct().ToList();
            receiptIdsFilter = await db.Receipts.AsNoTracking()
                .Where(r => scopedPurchaseIds.Contains(r.PurchaseId))
                .Select(r => r.Id)
                .ToListAsync(cancellationToken);
            if (receiptIdsFilter.Count == 0) return [];
        }
        else if (purchaseId is Guid pid)
        {
            receiptIdsFilter = await db.Receipts.AsNoTracking()
                .Where(r => r.PurchaseId == pid)
                .Select(r => r.Id)
                .ToListAsync(cancellationToken);
            if (receiptIdsFilter.Count == 0) return [];
        }

        var query = db.Units.AsNoTracking().Include(u => u.StockItem)
            .Where(u => u.Status == UnitStatus.Available || u.Status == UnitStatus.Scrapped);
        if (receiptIdsFilter is not null) query = query.Where(u => u.ReceiptId != null && receiptIdsFilter.Contains(u.ReceiptId.Value));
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

        List<string> redacted = [];
        if (!includeCosts) redacted.Add("acquisitionCost");
        if (!includeSerials) redacted.Add("serialNumber");
        IReadOnlyList<string> redactedFields = redacted.Count == 0 ? EmptyRedacted : redacted;

        return units.Select(u => new SupplierReturnUnitCandidate(
            u.Id, u.StockItem.Code, u.Name, u.Condition,
            includeSerials ? u.SerialNumber : null,
            includeCosts ? u.AcquisitionCost : null,
            u.Status,
            u.ReceiptId is Guid r && receiptPurchases.TryGetValue(r, out var p) ? p : null,
            redactedFields)).ToList();
    }

    /// <summary>Returns the purchase id linked to a unit's receipt, or null if the unit did not come from a purchase receipt.</summary>
    public async Task<Guid?> FindUnitPurchaseIdAsync(Guid unitId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var receiptId = await db.Units.AsNoTracking()
            .Where(u => u.Id == unitId)
            .Select(u => u.ReceiptId)
            .SingleOrDefaultAsync(cancellationToken);
        if (receiptId is not Guid rid) return null;
        return await db.Receipts.AsNoTracking()
            .Where(r => r.Id == rid)
            .Select(r => (Guid?)r.PurchaseId)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<SupplierReturnView> CreateAsync(SupplierReturnCreateCommand command, Guid actorId,
        bool includeSerials = true, CancellationToken cancellationToken = default, bool includeCosts = true) =>
        (await CreateTrackedAsync(command, actorId, includeSerials, cancellationToken, includeCosts)).View;

    /// <summary>Creates a supplier return while locking the target inventory unit and returning its prior status and unredacted refund amount for cross-module coordination.</summary>
    public async Task<(SupplierReturnView View, string? PreviousUnitStatus, decimal RecordedRefundAmount)> CreateTrackedAsync(
        SupplierReturnCreateCommand command, Guid actorId, bool includeSerials = true, CancellationToken cancellationToken = default,
        bool includeCosts = true)
    {
        var reason = command.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason))
            throw new RetailException(400, "A return reason is required.");
        if (reason.Length > 500)
            throw new RetailException(400, "Return reason is too long (at most 500 characters).");
        var category = ReturnService.ValidateCategory(command.Category) ?? ReturnCategory.Damaged;
        var settlement = ValidateSettlement(command.Settlement);
        var refund = decimal.Round(command.RefundAmount, 2);
        if (refund < 0)
            throw new RetailException(400, "The refund amount cannot be negative.");
        if (settlement == SupplierReturnSettlement.RefundToAccount && refund <= 0)
            throw new RetailException(400, "A cash/account refund must be greater than zero.");
        if (settlement == SupplierReturnSettlement.DeductFromOwed && refund <= 0)
            throw new RetailException(400, "The deduction must be more than zero.");
        if (settlement == SupplierReturnSettlement.CreditNote && refund <= 0)
            throw new RetailException(400, "A credit note amount must be greater than zero.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            string? itemCode = OrderRules.Optional(command.ItemCode, 64, "Item code");
            string? itemName = OrderRules.Optional(command.ItemName, 255, "Item name");
            string? serial = OrderRules.Optional(command.SerialNumber, StockItemRules.MaxSerialLength, "Serial number");
            Guid? purchaseId = command.PurchaseId;
            string? previousUnitStatus = null;
            InventoryUnit? lockedUnit = null;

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
                    if (purchaseId is Guid requestedPurchaseId && (unitPurchaseId is null || requestedPurchaseId != unitPurchaseId))
                        throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");
                    purchaseId ??= unitPurchaseId;
                }
                else if (purchaseId is not null)
                {
                    throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");
                }
                previousUnitStatus = unit.Status;
                // Keep unit.PartnerId intact to preserve financing history while removing the unit from active unsold stock.
                unit.Status = UnitStatus.Returned;
                unit.AssemblyId = null;
                unit.RowVersion++;
                lockedUnit = unit;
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
                Reason = reason,
                Notes = OrderRules.Optional(command.Notes, 500, "Notes"),
                CreatedByUserAccountId = actorId,
                CreatedAtUtc = now
            };

            if (settlement == SupplierReturnSettlement.RefundToAccount && refund > 0)
            {
                var rawReference = entity.PurchaseCode ?? entity.ItemCode ?? entity.SellerName;
                var reference = rawReference.Length <= 128 ? rawReference : rawReference[..128];
                var accountId = await MoneyLedger.PostInAsync(db, command.RefundAccountId, MoneyAccountKind.Cash,
                    new MoneyEntry(MoneySource.SupplierRefund, entity.Id, refund, reference, entity.Reason,
                        BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
                entity.RefundAccountId = accountId;
            }

            db.SupplierReturns.Add(entity);

            // DEC-14: record append-only partner settlement for returned partner-financed units (no double profit reversal, no invented debt, CreditNote != cash).
            if (lockedUnit?.PartnerId is Guid partnerId)
            {
                await db.LockPartnerAsync(partnerId, cancellationToken);
                var partner = await db.Partners.AsNoTracking().SingleOrDefaultAsync(p => p.Id == partnerId, cancellationToken);
                if (partner is not null)
                {
                    var priorSaleReversed = await db.PartnerEarnings.AsNoTracking()
                        .AnyAsync(e => e.UnitId == lockedUnit.Id && e.Status == EarningStatus.Reversed, cancellationToken);
                    var eval = PartnerReturnSettlementRules.Evaluate(
                        lockedUnit.AcquisitionCost, refund, settlement, partner.LossSharingEnabled, priorSaleReversed);
                    db.PartnerReturnSettlements.Add(new PartnerReturnSettlement
                    {
                        Id = Guid.CreateVersion7(),
                        SupplierReturnId = entity.Id,
                        PartnerId = partnerId,
                        UnitId = lockedUnit.Id,
                        AcquisitionCost = eval.AcquisitionCost,
                        RecoveredAmount = eval.RecoveredAmount,
                        VarianceAmount = eval.VarianceAmount,
                        SettlementType = settlement,
                        CashCollected = eval.CashCollected,
                        LossSharingEnabled = partner.LossSharingEnabled,
                        PartnerDebtCreated = eval.PartnerDebtCreated,
                        PriorSaleEarningReversed = priorSaleReversed,
                        OutcomeStatus = eval.OutcomeStatus,
                        RequiresOwnerDecision = eval.RequiresOwnerDecision,
                        Note = eval.Note,
                        ActorUserAccountId = actorId,
                        CreatedAtUtc = now
                    });
                }
            }

            // FUT-07: reverse PurchaseNetPercent commissions for THIS returned unit only (before payout -> Reversed; after payout -> ReversedAfterPayoutReview).
            if (lockedUnit is not null)
            {
                await CommissionService.ReversePurchaseCommissionsForSupplierReturnInTxAsync(
                    db, entity.Id, lockedUnit.Id, actorId, now, cancellationToken);
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (Map(entity, includeCosts, includeSerials), previousUnitStatus, entity.RefundAmount);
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
            var partnerSettlements = await db.PartnerReturnSettlements
                .Where(s => s.SupplierReturnId == returnId)
                .ToListAsync(cancellationToken);
            if (partnerSettlements.Count > 0) db.PartnerReturnSettlements.RemoveRange(partnerSettlements);

            await CommissionService.UndoCommissionReversalsForFailedReturnInTxAsync(db, returnId, cancellationToken);

            db.SupplierReturns.Remove(entity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public static string ValidateSettlement(string? settlement)
    {
        if (string.IsNullOrWhiteSpace(settlement)) return SupplierReturnSettlement.RefundToAccount;
        var trimmed = settlement.Trim();
        return trimmed is SupplierReturnSettlement.DeductFromOwed or SupplierReturnSettlement.RefundToAccount or SupplierReturnSettlement.CreditNote
            ? trimmed
            : throw new RetailException(400, "Settlement must be DeductFromOwed, RefundToAccount, or CreditNote.");
    }

    private IQueryable<SupplierReturn> ApplyFilters(IQueryable<SupplierReturn> source, SupplierReturnQuery query)
    {
        if (query.From is DateOnly f && query.To is DateOnly t && t < f)
            throw new RetailException(400, "The end date cannot be earlier than the start date.");
        if (query.SellerId is Guid sid) source = source.Where(item => item.SellerId == sid);
        if (query.PurchaseId is Guid pid) source = source.Where(item => item.PurchaseId == pid);
        if (!string.IsNullOrWhiteSpace(query.Category))
        {
            var cat = ReturnService.ValidateCategory(query.Category);
            if (cat is not null) source = source.Where(item => item.Category == cat);
        }
        if (!string.IsNullOrWhiteSpace(query.Settlement))
        {
            var settlement = ValidateSettlement(query.Settlement);
            source = source.Where(item => item.Settlement == settlement);
        }
        if (query.From is DateOnly from)
        {
            var (fromUtc, _) = BusinessDay.Range(from, from, businessZone);
            source = source.Where(item => item.CreatedAtUtc >= fromUtc);
        }
        if (query.To is DateOnly to)
        {
            var (_, toUtc) = BusinessDay.Range(to, to, businessZone);
            source = source.Where(item => item.CreatedAtUtc < toUtc);
        }
        return source;
    }

    private static async Task<SupplierReturnTotalsView> ComputeTotalsAsync(IQueryable<SupplierReturn> query, bool includeCosts,
        CancellationToken cancellationToken)
    {
        var grouped = await query
            .GroupBy(item => item.Settlement)
            .Select(g => new
            {
                Settlement = g.Key,
                Count = g.Count(),
                Total = g.Sum(x => (decimal?)x.RefundAmount) ?? 0m
            })
            .ToListAsync(cancellationToken);

        int refundCount = 0, deductCount = 0, creditCount = 0;
        decimal refundTotal = 0m, deductTotal = 0m, creditTotal = 0m;
        foreach (var row in grouped)
        {
            switch (row.Settlement)
            {
                case SupplierReturnSettlement.RefundToAccount:
                    refundCount = row.Count;
                    refundTotal = decimal.Round(row.Total, 2);
                    break;
                case SupplierReturnSettlement.DeductFromOwed:
                    deductCount = row.Count;
                    deductTotal = decimal.Round(row.Total, 2);
                    break;
                case SupplierReturnSettlement.CreditNote:
                    creditCount = row.Count;
                    creditTotal = decimal.Round(row.Total, 2);
                    break;
            }
        }
        var totalCount = refundCount + deductCount + creditCount;
        var totalAmount = decimal.Round(refundTotal + deductTotal + creditTotal, 2);
        return new SupplierReturnTotalsView(
            totalCount,
            includeCosts ? totalAmount : null,
            refundCount,
            includeCosts ? refundTotal : null,
            deductCount,
            includeCosts ? deductTotal : null,
            creditCount,
            includeCosts ? creditTotal : null,
            includeCosts ? EmptyRedacted : TotalsCostRedacted);
    }

    private static SupplierReturnView Map(SupplierReturn e, bool includeCosts, bool includeSerials)
    {
        List<string> redacted = [];
        if (!includeCosts) redacted.Add("refundAmount");
        if (!includeSerials) redacted.Add("serialNumber");
        return new(e.Id, e.SellerId, e.SellerName, e.PurchaseId, e.PurchaseCode, e.UnitId, e.ItemCode, e.ItemName,
            includeSerials ? e.SerialNumber : null, e.Category, e.Settlement,
            includeCosts ? e.RefundAmount : null,
            e.RefundAccountId, e.Reason, e.Notes, e.CreatedByUserAccountId, e.CreatedAtUtc,
            redacted.Count == 0 ? EmptyRedacted : redacted);
    }
}
