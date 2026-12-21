using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// FUT-07 Direct Item Commission Foundation:
/// - Beneficiaries (Employee or Broker; never creates login accounts or roles)
/// - Manual per-line / per-unit agreements across the 4 approved bases (multiple agreements allowed on the same unit)
/// - Preview with combined obligation before confirmation
/// - PurchaseNetPercent accrual on actual unit receipt (even when supplier is unpaid)
/// - Supplier-return reversal for returned units only (before payout: Reversed; after full or partial payout: payout intact,
///   unpaid portion cancelled, and exact disbursed portion separated for owner review; never auto-deducts from payroll)
/// - Explicit manual payout via Finance.Disburse (never auto-disbursed on accrual)
/// - Full-history server-aggregated beneficiary statement with separate pagination and cost/profit redaction
/// </summary>
public sealed partial class CommissionService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    private const int MoneyMovementReferenceMaxLength = 128;

    private static readonly IReadOnlyList<string> EmptyRedacted = [];
    private static readonly IReadOnlyList<string> AgreementRateRedacted = ["ratePercent"];
    private static readonly IReadOnlyList<string> LedgerCostRedacted = ["basisAmount", "ratePercent"];
    private static readonly IReadOnlyList<string> PreviewLineCostRedacted = ["ratePercent", "basisAmount", "estimatedAmount"];
    private static readonly IReadOnlyList<string> PreviewHeaderCostRedacted = ["unitCost", "profitBeforeCommission", "totalEstimatedObligation"];
    private static readonly IReadOnlyList<string> PreviewHeaderNoTotalCostRedacted = ["unitCost", "profitBeforeCommission"];

    // ── Beneficiaries ─────────────────────────────────────────────────────────

    public async Task<IReadOnlyList<CommissionBeneficiaryView>> ListBeneficiariesAsync(bool includeInactive = false,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.CommissionBeneficiaries.AsNoTracking();
        if (!includeInactive) query = query.Where(b => b.IsActive);
        return (await query.OrderBy(b => b.Name).ThenBy(b => b.Id).ToListAsync(cancellationToken))
            .Select(MapBeneficiary).ToList();
    }

    public async Task<CommissionBeneficiaryView> CreateBeneficiaryAsync(CommissionBeneficiaryRequest request,
        CancellationToken cancellationToken = default)
    {
        var (kind, name, phone, notes) = CommissionRules.ValidateBeneficiary(request.Kind, request.Name, request.Phone, request.Notes);
        var idempotencyKey = OrderRules.Optional(request.IdempotencyKey, CommissionRules.MaxIdempotencyKeyLength, "Idempotency key");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (idempotencyKey is not null)
        {
            var existing = await db.CommissionBeneficiaries.AsNoTracking()
                .SingleOrDefaultAsync(b => b.IdempotencyKey == idempotencyKey, cancellationToken);
            if (existing is not null)
            {
                EnsureBeneficiaryIdempotencyMatch(existing, kind, name, phone, request.UserAccountId, request.IsActive);
                return MapBeneficiary(existing);
            }
        }

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var entity = new CommissionBeneficiary
        {
            Id = Guid.CreateVersion7(),
            Kind = kind,
            Name = name,
            Phone = phone,
            UserAccountId = request.UserAccountId,
            IsActive = request.IsActive,
            Notes = notes,
            IdempotencyKey = idempotencyKey,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        db.CommissionBeneficiaries.Add(entity);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return MapBeneficiary(entity);
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation() && idempotencyKey is not null)
        {
            var existing = await db.CommissionBeneficiaries.AsNoTracking()
                .SingleOrDefaultAsync(b => b.IdempotencyKey == idempotencyKey, cancellationToken);
            if (existing is null) throw;
            EnsureBeneficiaryIdempotencyMatch(existing, kind, name, phone, request.UserAccountId, request.IsActive);
            return MapBeneficiary(existing);
        }
    }

    public async Task<CommissionBeneficiaryView> UpdateBeneficiaryAsync(Guid id, CommissionBeneficiaryRequest request,
        CancellationToken cancellationToken = default)
    {
        var rowVersion = request.RowVersion ?? throw new RetailException(400, "The beneficiary version is required.");
        var (kind, name, phone, notes) = CommissionRules.ValidateBeneficiary(request.Kind, request.Name, request.Phone, request.Notes);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var entity = await db.CommissionBeneficiaries.SingleOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new RetailException(404, "The commission beneficiary was not found.");
        if (entity.RowVersion != rowVersion)
            throw new RetailException(409, "The commission beneficiary was changed by another user.");
        entity.Kind = kind;
        entity.Name = name;
        entity.Phone = phone;
        entity.UserAccountId = request.UserAccountId;
        entity.IsActive = request.IsActive;
        entity.Notes = notes;
        entity.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        entity.RowVersion++;
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { throw new RetailException(409, "The commission beneficiary was changed by another user."); }
        return MapBeneficiary(entity);
    }

    // ── Direct Item Commission Agreements ────────────────────────────────────

    public async Task<IReadOnlyList<ItemCommissionAgreementView>> ListAgreementsAsync(Guid? beneficiaryId = null,
        Guid? purchaseId = null, Guid? purchaseLineId = null, Guid? unitId = null, string? status = null,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var filtered = FilterAgreements(db, beneficiaryId, purchaseId, purchaseLineId, unitId, status);

        var rows = await (from a in filtered
                          join b in db.CommissionBeneficiaries.AsNoTracking() on a.BeneficiaryId equals b.Id
                          orderby a.CreatedAtUtc descending, a.Id descending
                          select new { Agreement = a, BeneficiaryName = b.Name, BeneficiaryKind = b.Kind })
            .Take(500)
            .ToListAsync(cancellationToken);

        var unitMeta = await LoadUnitMetaAsync(db, rows.Select(x => x.Agreement.UnitId), cancellationToken);
        return rows.Select(x =>
        {
            var meta = x.Agreement.UnitId is Guid uid && unitMeta.TryGetValue(uid, out var info) ? info : default;
            return MapAgreement(x.Agreement, x.BeneficiaryName, x.BeneficiaryKind, includeCosts,
                itemCode: meta.Code, itemName: meta.Name);
        }).ToList();
    }

    /// <summary>Server-paginated list of direct item commission agreements (no 500 cap).</summary>
    public async Task<PagedResult<ItemCommissionAgreementView>> ListAgreementsPagedAsync(CommissionAgreementQuery query,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var filtered = FilterAgreements(db, query.BeneficiaryId, query.PurchaseId, query.PurchaseLineId, query.UnitId, query.Status);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);
        var total = await filtered.CountAsync(cancellationToken);
        if (total == 0) return new PagedResult<ItemCommissionAgreementView>([], page, pageSize, 0);

        var rows = await (from a in filtered
                          join b in db.CommissionBeneficiaries.AsNoTracking() on a.BeneficiaryId equals b.Id
                          orderby a.CreatedAtUtc descending, a.Id descending
                          select new { Agreement = a, BeneficiaryName = b.Name, BeneficiaryKind = b.Kind })
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(cancellationToken);

        var unitMeta = await LoadUnitMetaAsync(db, rows.Select(x => x.Agreement.UnitId), cancellationToken);
        var items = rows.Select(x =>
        {
            var meta = x.Agreement.UnitId is Guid uid && unitMeta.TryGetValue(uid, out var info) ? info : default;
            return MapAgreement(x.Agreement, x.BeneficiaryName, x.BeneficiaryKind, includeCosts,
                itemCode: meta.Code, itemName: meta.Name);
        }).ToList();

        return new PagedResult<ItemCommissionAgreementView>(items, page, pageSize, total);
    }

    /// <summary>Previews existing + proposed direct item commission obligations together so the authorized user sees total commitment before confirming.</summary>
    public async Task<CommissionPreviewView> PreviewAsync(CommissionPreviewRequest request, bool includeCosts = true,
        CancellationToken cancellationToken = default)
    {
        if (request.UnitCost < 0m) throw new RetailException(400, "Unit cost cannot be negative.");
        if (request.SalePrice < 0m) throw new RetailException(400, "Sale price cannot be negative.");
        if (request.DiscountAmount < 0m) throw new RetailException(400, "Discount amount cannot be negative.");
        if (request.DirectExpenseAmount < 0m) throw new RetailException(400, "Direct expense amount cannot be negative.");

        var unitCost = decimal.Round(request.UnitCost, 2);
        var netSale = CommissionRules.UnitNetSale(request.SalePrice, request.DiscountAmount);
        var profit = CommissionRules.UnitProfitBeforeCommission(request.SalePrice, request.DiscountAmount, unitCost, request.DirectExpenseAmount);

        var lines = new List<CommissionPreviewLineView>();
        var anyCostOrProfitLine = false;
        decimal runningTotal = 0m;

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (request.PurchaseLineId is not null || request.UnitId is not null)
        {
            var existingQuery = from a in db.ItemCommissionAgreements.AsNoTracking()
                                join b in db.CommissionBeneficiaries.AsNoTracking() on a.BeneficiaryId equals b.Id
                                where a.Status == CommissionAgreementStatus.Active
                                    && ((request.PurchaseLineId != null && a.PurchaseLineId == request.PurchaseLineId)
                                        || (request.UnitId != null && a.UnitId == request.UnitId))
                                orderby a.CreatedAtUtc
                                select new { Agreement = a, BeneficiaryName = b.Name };
            foreach (var row in await existingQuery.ToListAsync(cancellationToken))
            {
                var (basisAmt, commAmt) = CommissionRules.CalculateForBasis(row.Agreement.Basis, row.Agreement.RatePercent,
                    row.Agreement.FixedAmount, unitCost, request.SalePrice, request.DiscountAmount, request.DirectExpenseAmount);
                var exposesCost = CommissionRules.ExposesCostOrProfit(row.Agreement.Basis);
                if (exposesCost) anyCostOrProfitLine = true;
                runningTotal = decimal.Round(runningTotal + commAmt, 2);
                var hide = !includeCosts && exposesCost;
                lines.Add(new CommissionPreviewLineView(
                    row.Agreement.Id, IsExisting: true, row.Agreement.BeneficiaryId, row.BeneficiaryName,
                    row.Agreement.Basis, CommissionRules.AccrualTriggerFor(row.Agreement.Basis),
                    hide ? null : row.Agreement.RatePercent,
                    row.Agreement.FixedAmount,
                    hide ? null : basisAmt,
                    hide ? null : commAmt,
                    hide ? PreviewLineCostRedacted : EmptyRedacted));
            }
        }

        var proposed = request.Proposed ?? [];
        var proposedBeneficiaryIds = proposed.Select(p => p.BeneficiaryId).OfType<Guid>().Distinct().ToList();
        var beneficiaryNames = proposedBeneficiaryIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.CommissionBeneficiaries.AsNoTracking()
                .Where(b => proposedBeneficiaryIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, b => b.Name, cancellationToken);

        foreach (var item in proposed)
        {
            var (basis, rate, fixedAmt) = CommissionRules.ValidateBasisAndTerms(item.Basis, item.RatePercent, item.FixedAmount);
            var (basisAmt, commAmt) = CommissionRules.CalculateForBasis(basis, rate, fixedAmt,
                unitCost, request.SalePrice, request.DiscountAmount, request.DirectExpenseAmount);
            var exposesCost = CommissionRules.ExposesCostOrProfit(basis);
            if (exposesCost) anyCostOrProfitLine = true;
            runningTotal = decimal.Round(runningTotal + commAmt, 2);
            var name = item.BeneficiaryId is Guid bid && beneficiaryNames.TryGetValue(bid, out var resolvedName)
                ? resolvedName
                : (item.BeneficiaryName?.Trim() ?? string.Empty);
            var hide = !includeCosts && exposesCost;
            lines.Add(new CommissionPreviewLineView(
                AgreementId: null, IsExisting: false, item.BeneficiaryId, name,
                basis, CommissionRules.AccrualTriggerFor(basis),
                hide ? null : rate,
                fixedAmt,
                hide ? null : basisAmt,
                hide ? null : commAmt,
                hide ? PreviewLineCostRedacted : EmptyRedacted));
        }

        var redactTotal = !includeCosts && anyCostOrProfitLine;
        var headerRedacted = includeCosts
            ? EmptyRedacted
            : (redactTotal ? PreviewHeaderCostRedacted : PreviewHeaderNoTotalCostRedacted);

        return new CommissionPreviewView(
            includeCosts ? unitCost : null,
            netSale,
            includeCosts ? profit : null,
            redactTotal ? null : runningTotal,
            lines,
            headerRedacted);
    }

    public async Task<ItemCommissionAgreementView> CreateAgreementAsync(ItemCommissionAgreementRequest request, Guid actorId,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        if (request.PurchaseLineId is null && request.UnitId is null)
            throw new RetailException(400, "A commission agreement must reference a purchase line or a unit.");
        var (basis, rate, fixedAmt) = CommissionRules.ValidateBasisAndTerms(request.Basis, request.RatePercent, request.FixedAmount);
        var notes = OrderRules.Optional(request.Notes, CommissionRules.MaxNotesLength, "Notes");
        var idempotencyKey = OrderRules.Optional(request.IdempotencyKey, CommissionRules.MaxIdempotencyKeyLength, "Idempotency key");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);

        // Check idempotency FIRST so a genuine retry after a downstream receipt/sale/deactivation still returns the original agreement.
        if (idempotencyKey is not null)
        {
            var existing = await db.ItemCommissionAgreements.AsNoTracking()
                .SingleOrDefaultAsync(a => a.IdempotencyKey == idempotencyKey, cancellationToken);
            if (existing is not null)
            {
                EnsureAgreementIdempotencyMatch(existing, request, basis, rate, fixedAmt);
                return await LoadMappedAgreementAsync(db, existing, includeCosts, cancellationToken);
            }
        }

        var beneficiary = await db.CommissionBeneficiaries.AsNoTracking()
            .SingleOrDefaultAsync(b => b.Id == request.BeneficiaryId, cancellationToken)
            ?? throw new RetailException(404, "The commission beneficiary was not found.");
        if (!beneficiary.IsActive)
            throw new RetailException(409, "Inactive commission beneficiaries cannot receive new agreements.");

        var resolvedPurchaseId = request.PurchaseId;
        var resolvedPurchaseLineId = request.PurchaseLineId;
        string? itemCode = null;
        string? itemName = null;

        if (request.UnitId is Guid unitId)
        {
            var unit = await db.Units.AsNoTracking()
                .Include(u => u.StockItem)
                .SingleOrDefaultAsync(u => u.Id == unitId, cancellationToken)
                ?? throw new RetailException(404, "The inventory unit was not found.");

            if (unit.Status is UnitStatus.Returned or UnitStatus.Scrapped)
                throw new RetailException(409, "Cannot attach a commission agreement to a returned or scrapped unit.");
            if (basis == CommissionBasis.PurchaseNetPercent)
                throw new RetailException(409, "Purchase receipt percentage commissions must be attached to a purchase line before goods receipt.");
            if (unit.Status is UnitStatus.Sold or UnitStatus.PendingInspection)
                throw new RetailException(409, "Cannot attach a sale or profit commission agreement to a unit that has already been sold.");
            if (request.PurchaseLineId is Guid plid && unit.PurchaseLineId != plid)
                throw new RetailException(400, "The selected unit does not belong to the chosen purchase line.");

            Guid? unitPurchaseId = null;
            if (unit.ReceiptId is Guid receiptId)
            {
                unitPurchaseId = await db.Receipts.AsNoTracking()
                    .Where(r => r.Id == receiptId)
                    .Select(r => (Guid?)r.PurchaseId)
                    .FirstOrDefaultAsync(cancellationToken);
            }
            if (request.PurchaseId is Guid pid && (unitPurchaseId is null || unitPurchaseId != pid))
                throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");

            resolvedPurchaseId ??= unitPurchaseId;
            resolvedPurchaseLineId ??= unit.PurchaseLineId;
            itemCode = unit.StockItem.Code;
            itemName = unit.Name;
        }

        var entity = new ItemCommissionAgreement
        {
            Id = Guid.CreateVersion7(),
            BeneficiaryId = beneficiary.Id,
            PurchaseId = resolvedPurchaseId,
            PurchaseLineId = resolvedPurchaseLineId,
            UnitId = request.UnitId,
            Basis = basis,
            RatePercent = rate,
            FixedAmount = fixedAmt,
            Status = CommissionAgreementStatus.Active,
            Notes = notes,
            IdempotencyKey = idempotencyKey,
            CreatedByUserAccountId = actorId,
            CreatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime()
        };
        db.ItemCommissionAgreements.Add(entity);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return MapAgreement(entity, beneficiary.Name, beneficiary.Kind, includeCosts, itemCode: itemCode, itemName: itemName);
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation() && idempotencyKey is not null)
        {
            var existing = await db.ItemCommissionAgreements.AsNoTracking()
                .SingleOrDefaultAsync(a => a.IdempotencyKey == idempotencyKey, cancellationToken);
            if (existing is null) throw;
            EnsureAgreementIdempotencyMatch(existing, request, basis, rate, fixedAmt);
            return await LoadMappedAgreementAsync(db, existing, includeCosts, cancellationToken);
        }
    }

    /// <summary>Looks up an existing agreement by idempotency key (used by Host coordinator before acquiring purchase locks).</summary>
    public async Task<ItemCommissionAgreementView?> FindAgreementByIdempotencyKeyAsync(ItemCommissionAgreementRequest request,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        var idempotencyKey = OrderRules.Optional(request.IdempotencyKey, CommissionRules.MaxIdempotencyKeyLength, "Idempotency key");
        if (idempotencyKey is null) return null;
        var (basis, rate, fixedAmt) = CommissionRules.ValidateBasisAndTerms(request.Basis, request.RatePercent, request.FixedAmount);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var existing = await db.ItemCommissionAgreements.AsNoTracking()
            .SingleOrDefaultAsync(a => a.IdempotencyKey == idempotencyKey, cancellationToken);
        if (existing is null) return null;
        EnsureAgreementIdempotencyMatch(existing, request, basis, rate, fixedAmt);
        return await LoadMappedAgreementAsync(db, existing, includeCosts, cancellationToken);
    }

    public async Task<ItemCommissionAgreementView> CancelAgreementAsync(Guid id, long rowVersion, Guid actorId,
        bool includeCosts = true, CancellationToken cancellationToken = default, string? idempotencyKey = null)
    {
        var cancelKey = OrderRules.Optional(idempotencyKey, CommissionRules.MaxIdempotencyKeyLength, "Idempotency key");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var entity = await db.ItemCommissionAgreements.SingleOrDefaultAsync(a => a.Id == id, cancellationToken)
            ?? throw new RetailException(404, "The commission agreement was not found.");

        if (entity.Status == CommissionAgreementStatus.Cancelled)
        {
            if (cancelKey is not null && string.Equals(entity.CancelIdempotencyKey, cancelKey, StringComparison.Ordinal))
                return await LoadMappedAgreementAsync(db, entity, includeCosts, cancellationToken);
            if (entity.RowVersion != rowVersion)
                throw new RetailException(409, "The commission agreement was changed by another user.");
            return await LoadMappedAgreementAsync(db, entity, includeCosts, cancellationToken);
        }

        if (entity.RowVersion != rowVersion)
            throw new RetailException(409, "The commission agreement was changed by another user.");

        entity.Status = CommissionAgreementStatus.Cancelled;
        entity.CancelledAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        entity.CancelledByUserAccountId = actorId;
        entity.CancelIdempotencyKey = cancelKey;
        entity.RowVersion++;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            if (cancelKey is not null)
            {
                var current = await db.ItemCommissionAgreements.AsNoTracking()
                    .SingleOrDefaultAsync(a => a.Id == id, cancellationToken);
                if (current is not null
                    && current.Status == CommissionAgreementStatus.Cancelled
                    && string.Equals(current.CancelIdempotencyKey, cancelKey, StringComparison.Ordinal))
                {
                    return await LoadMappedAgreementAsync(db, current, includeCosts, cancellationToken);
                }
            }
            throw new RetailException(409, "The commission agreement was changed by another user.");
        }

        return await LoadMappedAgreementAsync(db, entity, includeCosts, cancellationToken);
    }

    // ── Cross-Module Coordination Helpers (Called under Purchase Lock in Host) ─

    /// <summary>Returns purchase line IDs on a purchase that currently have at least one active commission agreement.</summary>
    public async Task<HashSet<Guid>> GetActiveAgreementLineIdsForPurchaseAsync(Guid purchaseId, IReadOnlyCollection<Guid> lineIds,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var distinctLines = lineIds.Distinct().ToList();
        var ids = await db.ItemCommissionAgreements.AsNoTracking()
            .Where(a => a.Status == CommissionAgreementStatus.Active
                && a.PurchaseLineId != null
                && (a.PurchaseId == purchaseId || (distinctLines.Count > 0 && distinctLines.Contains(a.PurchaseLineId.Value))))
            .Select(a => a.PurchaseLineId!.Value)
            .Distinct()
            .ToListAsync(cancellationToken);
        return ids.ToHashSet();
    }

    /// <summary>
    /// Cancels active agreements when a draft purchase is cancelled (<paramref name="lineLevelOnly"/> = false)
    /// or when unreceived remaining lines are cancelled (<paramref name="lineLevelOnly"/> = true for lines with 0 received units).
    /// </summary>
    public async Task<int> CancelActiveForPurchaseLinesAsync(Guid? purchaseId, IReadOnlyCollection<Guid> lineIds,
        Guid actorId, string reasonNote, bool lineLevelOnly = false, CancellationToken cancellationToken = default)
    {
        var distinctLines = lineIds.Distinct().ToList();
        if (purchaseId is null && distinctLines.Count == 0) return 0;

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.ItemCommissionAgreements.Where(a => a.Status == CommissionAgreementStatus.Active);
        if (lineLevelOnly)
        {
            if (distinctLines.Count == 0) return 0;
            query = query.Where(a => a.UnitId == null && a.PurchaseLineId != null && distinctLines.Contains(a.PurchaseLineId.Value));
        }
        else
        {
            query = query.Where(a => (purchaseId != null && a.PurchaseId == purchaseId)
                || (distinctLines.Count > 0 && a.PurchaseLineId != null && distinctLines.Contains(a.PurchaseLineId.Value)));
        }

        var agreements = await query.ToListAsync(cancellationToken);
        if (agreements.Count == 0) return 0;

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        foreach (var ag in agreements)
        {
            ag.Status = CommissionAgreementStatus.Cancelled;
            ag.CancelledAtUtc = now;
            ag.CancelledByUserAccountId = actorId;
            ag.Notes = AppendReasonNote(ag.Notes, reasonNote);
            ag.RowVersion++;
        }
        await db.SaveChangesAsync(cancellationToken);
        return agreements.Count;
    }

    /// <summary>Returns the PurchaseId linked to an agreement (or null) so Host can lock the owning purchase on cancel.</summary>
    public async Task<Guid?> GetAgreementPurchaseIdAsync(Guid agreementId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.ItemCommissionAgreements.AsNoTracking()
            .Where(a => a.Id == agreementId)
            .Select(a => a.PurchaseId)
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>Reads an inventory unit's receipt/purchase/line ownership for cross-module commission validation.</summary>
    public async Task<UnitCommissionOwnership?> FindUnitOwnershipForCommissionAsync(Guid unitId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var unit = await db.Units.AsNoTracking()
            .Where(u => u.Id == unitId)
            .Select(u => new { u.Id, u.ReceiptId, u.PurchaseLineId, u.Status, ItemCode = u.StockItem.Code, u.Name })
            .SingleOrDefaultAsync(cancellationToken);
        if (unit is null) return null;

        Guid? purchaseId = null;
        if (unit.ReceiptId is Guid rid)
        {
            purchaseId = await db.Receipts.AsNoTracking()
                .Where(r => r.Id == rid)
                .Select(r => (Guid?)r.PurchaseId)
                .FirstOrDefaultAsync(cancellationToken);
        }
        return new UnitCommissionOwnership(unit.Id, unit.ReceiptId, purchaseId, unit.PurchaseLineId, unit.Status, unit.ItemCode, unit.Name);
    }

    // ── Phase 03 Accrual Hook: Goods Receipt (PurchaseNetPercent ONLY) ───────

    /// <summary>
    /// Accrues active <see cref="CommissionBasis.PurchaseNetPercent"/> agreements for units actually received in one batch,
    /// even if the supplier has not yet been paid. Deferred profit/sale agreements are NOT accrued here (they wait for Phases 07/09).
    /// Idempotent per (AgreementId, UnitId, EntryType='Accrual', SourceEventId=receiptBatchId).
    /// </summary>
    public async Task<int> AccrueForPurchaseReceiptAsync(Guid purchaseId, Guid receiptBatchId,
        IReadOnlyList<ReceiptCommissionUnit> units, Guid actorId, CancellationToken cancellationToken = default)
    {
        if (units.Count == 0) return 0;
        var lineIds = units.Select(u => u.PurchaseLineId).OfType<Guid>().Distinct().ToList();
        var unitIds = units.Select(u => u.UnitId).Distinct().ToList();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var agreements = await db.ItemCommissionAgreements.AsNoTracking()
            .Where(a => a.Status == CommissionAgreementStatus.Active
                && a.Basis == CommissionBasis.PurchaseNetPercent
                && ((a.PurchaseLineId != null && lineIds.Contains(a.PurchaseLineId.Value))
                    || (a.UnitId != null && unitIds.Contains(a.UnitId.Value))))
            .OrderBy(a => a.CreatedAtUtc).ThenBy(a => a.Id)
            .ToListAsync(cancellationToken);
        if (agreements.Count == 0) return 0;

        var agreementIds = agreements.Select(a => a.Id).ToList();
        var existingPairs = (await db.CommissionLedgerEntries.AsNoTracking()
                .Where(e => agreementIds.Contains(e.AgreementId)
                    && e.EntryType == CommissionEntryType.Accrual
                    && e.SourceEventId == receiptBatchId
                    && e.UnitId != null)
                .Select(e => new { e.AgreementId, UnitId = e.UnitId!.Value })
                .ToListAsync(cancellationToken))
            .Select(x => (x.AgreementId, x.UnitId))
            .ToHashSet();

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var added = 0;
        foreach (var unit in units)
        {
            foreach (var agreement in agreements)
            {
                var matches = (agreement.UnitId is Guid auid && auid == unit.UnitId)
                    || (agreement.UnitId is null && agreement.PurchaseLineId is Guid aplid && aplid == unit.PurchaseLineId);
                if (!matches) continue;
                if (!existingPairs.Add((agreement.Id, unit.UnitId))) continue;

                var basisAmount = decimal.Round(Math.Max(0m, unit.AcquisitionCost), 2);
                var amount = CommissionRules.CalculatePurchaseNet(basisAmount, agreement.RatePercent ?? 0m);
                if (amount <= 0m) continue;

                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreement.Id,
                    BeneficiaryId = agreement.BeneficiaryId,
                    UnitId = unit.UnitId,
                    PurchaseId = agreement.PurchaseId ?? purchaseId,
                    PurchaseLineId = unit.PurchaseLineId ?? agreement.PurchaseLineId,
                    Basis = agreement.Basis,
                    BasisAmount = basisAmount,
                    RatePercent = agreement.RatePercent,
                    FixedAmount = null,
                    Amount = amount,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.Accrued,
                    SourceEventType = CommissionSourceEventType.PurchaseReceipt,
                    SourceEventId = receiptBatchId,
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = now
                });
                added++;
            }
        }

        if (added == 0) return 0;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return added;
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return 0;
        }
    }

    /// <summary>Compensating cleanup if a multi-module purchase receipt batch fails after accruals were written.</summary>
    public async Task RollbackUnpaidForReceiptBatchAsync(Guid receiptBatchId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var entries = await db.CommissionLedgerEntries
            .Where(e => e.SourceEventType == CommissionSourceEventType.PurchaseReceipt
                && e.SourceEventId == receiptBatchId
                && e.PaidAmount == 0m)
            .ToListAsync(cancellationToken);
        if (entries.Count == 0) return;
        db.CommissionLedgerEntries.RemoveRange(entries);
        await db.SaveChangesAsync(cancellationToken);
    }

    // ── Phase 03 Reversal Hook: Supplier Return (inside Retail TX) ───────────

    /// <summary>
    /// Reverses <see cref="CommissionBasis.PurchaseNetPercent"/> accruals for ONE unit returned to its supplier.
    /// - Acquires beneficiary row locks BEFORE loading tracked accruals to eliminate TOCTOU races with concurrent payouts.
    /// - Before payout (<c>PaidAmount == 0</c>): marks original accrual <c>Reversed</c> and inserts negative <c>Reversal</c> (<c>Reversed</c>, <c>ReversedPaidAmount = 0</c>).
    /// - After full or partial payout (<c>PaidAmount &gt; 0</c>): preserves payout &amp; cash movement intact, blocks any further payout on the accrual,
    ///   and records <c>ReversedPaidAmount = min(Amount, PaidAmount)</c> so the unpaid cancelled portion and actual disbursed portion needing owner review
    ///   are strictly separated (never auto-deducts from payroll or creates debt).
    /// Idempotent: skips any accrual already reversed.
    /// </summary>
    internal static async Task ReversePurchaseCommissionsForSupplierReturnInTxAsync(RetailDbContext db, Guid supplierReturnId,
        Guid unitId, Guid actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var beneficiaryIds = await db.CommissionLedgerEntries.AsNoTracking()
            .Where(e => e.UnitId == unitId
                && e.EntryType == CommissionEntryType.Accrual
                && e.Basis == CommissionBasis.PurchaseNetPercent
                && e.Status != CommissionEntryStatus.Reversed
                && e.Status != CommissionEntryStatus.ReversedAfterPayoutReview)
            .Select(e => e.BeneficiaryId)
            .Distinct()
            .OrderBy(id => id)
            .ToListAsync(cancellationToken);
        if (beneficiaryIds.Count == 0) return;

        foreach (var bid in beneficiaryIds)
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM commission_beneficiaries WHERE id = {bid} FOR UPDATE", cancellationToken);

        var accruals = await db.CommissionLedgerEntries
            .Where(e => e.UnitId == unitId
                && e.EntryType == CommissionEntryType.Accrual
                && e.Basis == CommissionBasis.PurchaseNetPercent
                && e.Status != CommissionEntryStatus.Reversed
                && e.Status != CommissionEntryStatus.ReversedAfterPayoutReview)
            .OrderBy(e => e.CreatedAtUtc).ThenBy(e => e.Id)
            .ToListAsync(cancellationToken);
        if (accruals.Count == 0) return;

        var accrualIds = accruals.Select(a => a.Id).ToList();
        var alreadyReversedIds = (await db.CommissionLedgerEntries.AsNoTracking()
                .Where(e => e.EntryType == CommissionEntryType.Reversal && e.ReversedEntryId != null && accrualIds.Contains(e.ReversedEntryId.Value))
                .Select(e => e.ReversedEntryId!.Value)
                .ToListAsync(cancellationToken))
            .ToHashSet();

        foreach (var accrual in accruals)
        {
            if (alreadyReversedIds.Contains(accrual.Id)) continue;
            var paidPortion = decimal.Round(Math.Min(accrual.Amount, Math.Max(0m, accrual.PaidAmount)), 2);
            var unpaidPortion = decimal.Round(Math.Max(0m, accrual.Amount - paidPortion), 2);
            var paidBeforeReturn = paidPortion > 0m;
            var reversalStatus = paidBeforeReturn
                ? CommissionEntryStatus.ReversedAfterPayoutReview
                : CommissionEntryStatus.Reversed;
            accrual.Status = reversalStatus;

            string note;
            if (!paidBeforeReturn)
                note = "Reversed automatically on supplier return before payout.";
            else if (unpaidPortion > 0m)
                note = $"Supplier return after partial commission payout: {unpaidPortion:0.00} unpaid accrual reversed; {paidPortion:0.00} already disbursed preserved for owner review.";
            else
                note = "Supplier return after commission payout; payout preserved and linked reversal flagged for owner review.";

            db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
            {
                Id = Guid.CreateVersion7(),
                AgreementId = accrual.AgreementId,
                BeneficiaryId = accrual.BeneficiaryId,
                UnitId = accrual.UnitId,
                PurchaseId = accrual.PurchaseId,
                PurchaseLineId = accrual.PurchaseLineId,
                OrderId = accrual.OrderId,
                Basis = accrual.Basis,
                BasisAmount = accrual.BasisAmount,
                RatePercent = accrual.RatePercent,
                FixedAmount = accrual.FixedAmount,
                Amount = decimal.Round(-accrual.Amount, 2),
                PaidAmount = 0m,
                ReversedPaidAmount = paidPortion,
                EntryType = CommissionEntryType.Reversal,
                Status = reversalStatus,
                SourceEventType = CommissionSourceEventType.SupplierReturn,
                SourceEventId = supplierReturnId,
                ReversedEntryId = accrual.Id,
                Note = note,
                ActorUserAccountId = actorId,
                CreatedAtUtc = now
            });
        }
    }

    /// <summary>Restores accruals if a cross-module supplier return deduction failed and had to be rolled back.</summary>
    internal static async Task UndoCommissionReversalsForFailedReturnInTxAsync(RetailDbContext db, Guid supplierReturnId,
        CancellationToken cancellationToken)
    {
        var reversals = await db.CommissionLedgerEntries
            .Where(e => e.EntryType == CommissionEntryType.Reversal
                && e.SourceEventType == CommissionSourceEventType.SupplierReturn
                && e.SourceEventId == supplierReturnId)
            .ToListAsync(cancellationToken);
        if (reversals.Count == 0) return;

        var reversedIds = reversals.Select(r => r.ReversedEntryId).OfType<Guid>().Distinct().ToList();
        if (reversedIds.Count > 0)
        {
            var originals = await db.CommissionLedgerEntries
                .Where(e => reversedIds.Contains(e.Id))
                .ToListAsync(cancellationToken);
            foreach (var orig in originals)
            {
                orig.Status = orig.PaidAmount >= orig.Amount
                    ? CommissionEntryStatus.Paid
                    : CommissionEntryStatus.Accrued;
            }
        }
        db.CommissionLedgerEntries.RemoveRange(reversals);
    }

    // ── P05-FIN-03: SaleFixedAmount Lifecycle (Completed + Paid, Reversed on Customer Return) ──

    /// <summary>
    /// Accrues active <see cref="CommissionBasis.SaleFixedAmount"/> agreements for units sold in a completed order
    /// strictly when BOTH completion AND full collection (<c>PaymentStatus == Paid &amp;&amp; PaidAmount &gt;= Total</c>) hold together,
    /// including on owner-approved below-cost offers (P05-FIN-03). Does not accrue percentage or purchase commissions.
    /// - Excludes any unit with a non-rejected customer return (Inspected or PendingInspection) on this order (P05-REVERIFY-01);
    ///   units whose pending return is later rejected accrue atomically inside <see cref="ReturnService.RejectReturnAsync"/>.
    /// - Never renews a prior agreement on resale of a returned unit across orders, even when the first return occurred before
    ///   order completion and left no prior commission ledger entry (P05-REVERIFY-02 / FUT-07).
    /// </summary>
    internal static async Task AccrueSaleFixedForCompletedOrderInTxAsync(RetailDbContext db, StoreOrder order,
        Guid actorId, DateTimeOffset now, CancellationToken cancellationToken, Guid? ignoredReturnId = null)
    {
        if (order.PaymentStatus != PaymentStatus.Paid || order.PaidAmount < order.Total)
            return;

        var components = order.Items.SelectMany(item => item.Components).ToList();
        if (components.Count == 0) return;

        var unitIds = components.Select(c => c.UnitId).Distinct().ToList();
        var blockingReturnUnitIds = (await db.OrderReturns.AsNoTracking()
                .Where(r => r.OrderId == order.Id
                    && r.UnitId != null
                    && unitIds.Contains(r.UnitId.Value)
                    && r.Status != ReturnStatus.Rejected
                    && (ignoredReturnId == null || r.Id != ignoredReturnId.Value))
                .Select(r => r.UnitId!.Value)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();

        var eligibleUnitIds = unitIds.Where(uid => !blockingReturnUnitIds.Contains(uid)).ToList();
        if (eligibleUnitIds.Count == 0) return;

        var unitsById = await db.Units.AsNoTracking()
            .Where(u => eligibleUnitIds.Contains(u.Id))
            .Select(u => new { u.Id, u.PurchaseLineId })
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        var purchaseLineIds = unitsById.Values
            .Select(u => u.PurchaseLineId)
            .OfType<Guid>()
            .Distinct()
            .ToList();

        var agreements = await db.ItemCommissionAgreements.AsNoTracking()
            .Where(a => a.Status == CommissionAgreementStatus.Active
                && a.Basis == CommissionBasis.SaleFixedAmount
                && ((a.UnitId != null && eligibleUnitIds.Contains(a.UnitId.Value))
                    || (a.UnitId == null && a.PurchaseLineId != null && purchaseLineIds.Contains(a.PurchaseLineId.Value))))
            .OrderBy(a => a.CreatedAtUtc).ThenBy(a => a.Id)
            .ToListAsync(cancellationToken);
        if (agreements.Count == 0) return;

        var agreementIds = agreements.Select(a => a.Id).ToList();
        // Check prior OrderCompleted accruals across ALL orders (not just order.Id) so a returned unit never renews the same agreement on resale.
        var alreadyAccruedPairs = (await db.CommissionLedgerEntries.AsNoTracking()
                .Where(e => agreementIds.Contains(e.AgreementId)
                    && e.EntryType == CommissionEntryType.Accrual
                    && e.SourceEventType == CommissionSourceEventType.OrderCompleted
                    && e.UnitId != null
                    && eligibleUnitIds.Contains(e.UnitId.Value))
                .Select(e => new { e.AgreementId, UnitId = e.UnitId!.Value })
                .ToListAsync(cancellationToken))
            .Select(x => (x.AgreementId, x.UnitId))
            .ToHashSet();

        // Check prior inspected customer returns on other orders so even a pre-completion return (0 prior ledger entries)
        // never auto-renews a purchase-line agreement or pre-return unit agreement on resale.
        var latestPriorReturnByUnit = await db.OrderReturns.AsNoTracking()
            .Where(r => r.UnitId != null
                && eligibleUnitIds.Contains(r.UnitId.Value)
                && r.Status == ReturnStatus.Inspected
                && (r.OrderId == null || (r.OrderId != order.Id && !db.Orders.Any(o => o.Id == r.OrderId && o.Status == OrderStatus.Cancelled))))
            .GroupBy(r => r.UnitId!.Value)
            .Select(g => new { UnitId = g.Key, LatestAtUtc = g.Max(r => r.InspectedAtUtc ?? r.CreatedAtUtc) })
            .ToDictionaryAsync(x => x.UnitId, x => x.LatestAtUtc, cancellationToken);

        foreach (var component in components)
        {
            var hasBlockingReturn = blockingReturnUnitIds.Contains(component.UnitId);
            if (hasBlockingReturn) continue;

            unitsById.TryGetValue(component.UnitId, out var unitInfo);
            var unitPurchaseLineId = unitInfo?.PurchaseLineId;
            DateTimeOffset? latestPriorReturnAtUtc = latestPriorReturnByUnit.TryGetValue(component.UnitId, out var priorAt)
                ? priorAt
                : null;

            foreach (var agreement in agreements)
            {
                var eligible = CommissionRules.IsSaleFixedAgreementEligibleForUnit(
                    agreement.UnitId,
                    agreement.PurchaseLineId,
                    agreement.CreatedAtUtc,
                    component.UnitId,
                    unitPurchaseLineId,
                    hasBlockingReturnOnCurrentOrder: false,
                    hasPriorSaleAccrualForPair: alreadyAccruedPairs.Contains((agreement.Id, component.UnitId)),
                    latestPriorInspectedReturnAtUtc: latestPriorReturnAtUtc);
                if (!eligible) continue;
                if (!alreadyAccruedPairs.Add((agreement.Id, component.UnitId))) continue;

                var amount = CommissionRules.CalculateSaleFixed(agreement.FixedAmount ?? 0m);
                if (amount <= 0m) continue;

                var basisAmount = CommissionRules.UnitNetSale(component.RevenueAmount, component.DiscountAmount);
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreement.Id,
                    BeneficiaryId = agreement.BeneficiaryId,
                    UnitId = component.UnitId,
                    PurchaseId = agreement.PurchaseId,
                    PurchaseLineId = unitPurchaseLineId ?? agreement.PurchaseLineId,
                    OrderId = order.Id,
                    Basis = CommissionBasis.SaleFixedAmount,
                    BasisAmount = basisAmount,
                    RatePercent = null,
                    FixedAmount = agreement.FixedAmount,
                    Amount = amount,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.Accrued,
                    SourceEventType = CommissionSourceEventType.OrderCompleted,
                    SourceEventId = order.Id,
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = now
                });
            }
        }
    }

    /// <summary>
    /// Settles/reverses <see cref="CommissionBasis.SaleFixedAmount"/> accruals for one customer-returned unit inside the return inspection TX (P05-FIN-03),
    /// and closes any active unit-level <see cref="CommissionBasis.SaleFixedAmount"/> agreements bound to this unit so they are never
    /// automatically renewed on resale even if the return happened before order completion (P05-REVERIFY-02).
    /// Locks beneficiary rows first to serialize with payouts, reverses unpaid accruals cleanly, and preserves already-paid amounts under
    /// <see cref="CommissionEntryStatus.ReversedAfterPayoutReview"/>. Never touches purchase, percentage, or multi-unit purchase-line agreements.
    /// </summary>
    internal static async Task ReverseSaleFixedForCustomerReturnInTxAsync(RetailDbContext db, Guid orderReturnId,
        Guid orderId, Guid unitId, Guid actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var beneficiaryIds = await db.CommissionLedgerEntries.AsNoTracking()
            .Where(e => e.OrderId == orderId
                && e.UnitId == unitId
                && e.EntryType == CommissionEntryType.Accrual
                && e.Basis == CommissionBasis.SaleFixedAmount
                && e.Status != CommissionEntryStatus.Reversed
                && e.Status != CommissionEntryStatus.ReversedAfterPayoutReview)
            .Select(e => e.BeneficiaryId)
            .Distinct()
            .OrderBy(id => id)
            .ToListAsync(cancellationToken);

        if (beneficiaryIds.Count > 0)
        {
            foreach (var bid in beneficiaryIds)
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM commission_beneficiaries WHERE id = {bid} FOR UPDATE", cancellationToken);

            var accruals = await db.CommissionLedgerEntries
                .Where(e => e.OrderId == orderId
                    && e.UnitId == unitId
                    && e.EntryType == CommissionEntryType.Accrual
                    && e.Basis == CommissionBasis.SaleFixedAmount
                    && e.Status != CommissionEntryStatus.Reversed
                    && e.Status != CommissionEntryStatus.ReversedAfterPayoutReview)
                .OrderBy(e => e.CreatedAtUtc).ThenBy(e => e.Id)
                .ToListAsync(cancellationToken);

            if (accruals.Count > 0)
            {
                var accrualIds = accruals.Select(a => a.Id).ToList();
                var alreadyReversedIds = (await db.CommissionLedgerEntries.AsNoTracking()
                        .Where(e => e.EntryType == CommissionEntryType.Reversal && e.ReversedEntryId != null && accrualIds.Contains(e.ReversedEntryId.Value))
                        .Select(e => e.ReversedEntryId!.Value)
                        .ToListAsync(cancellationToken))
                    .ToHashSet();

                foreach (var accrual in accruals)
                {
                    if (alreadyReversedIds.Contains(accrual.Id)) continue;
                    var paidPortion = decimal.Round(Math.Min(accrual.Amount, Math.Max(0m, accrual.PaidAmount)), 2);
                    var unpaidPortion = decimal.Round(Math.Max(0m, accrual.Amount - paidPortion), 2);
                    var paidBeforeReturn = paidPortion > 0m;
                    var reversalStatus = paidBeforeReturn
                        ? CommissionEntryStatus.ReversedAfterPayoutReview
                        : CommissionEntryStatus.Reversed;
                    accrual.Status = reversalStatus;

                    string note;
                    if (!paidBeforeReturn)
                        note = "Reversed automatically on customer return before payout.";
                    else if (unpaidPortion > 0m)
                        note = $"Customer return after partial commission payout: {unpaidPortion:0.00} unpaid accrual reversed; {paidPortion:0.00} already disbursed preserved for owner review.";
                    else
                        note = "Customer return after commission payout; payout preserved and linked reversal flagged for owner review.";

                    db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                    {
                        Id = Guid.CreateVersion7(),
                        AgreementId = accrual.AgreementId,
                        BeneficiaryId = accrual.BeneficiaryId,
                        UnitId = accrual.UnitId,
                        PurchaseId = accrual.PurchaseId,
                        PurchaseLineId = accrual.PurchaseLineId,
                        OrderId = accrual.OrderId,
                        Basis = accrual.Basis,
                        BasisAmount = accrual.BasisAmount,
                        RatePercent = accrual.RatePercent,
                        FixedAmount = accrual.FixedAmount,
                        Amount = decimal.Round(-accrual.Amount, 2),
                        PaidAmount = 0m,
                        ReversedPaidAmount = paidPortion,
                        EntryType = CommissionEntryType.Reversal,
                        Status = reversalStatus,
                        SourceEventType = CommissionSourceEventType.CustomerReturn,
                        SourceEventId = orderReturnId,
                        ReversedEntryId = accrual.Id,
                        Note = note,
                        ActorUserAccountId = actorId,
                        CreatedAtUtc = now
                    });
                }
            }
        }

        await CloseUnitSaleFixedAgreementsOnCustomerReturnInTxAsync(db, unitId, actorId, now, cancellationToken);
    }

    /// <summary>
    /// Closes active unit-level <see cref="CommissionBasis.SaleFixedAmount"/> agreements bound specifically to a customer-returned unit
    /// so they cannot renew automatically on resale (even if the return happened before order completion or at the same timestamp),
    /// while leaving purchase-line agreements intact for other units and leaving all other commission bases untouched.
    /// </summary>
    private static async Task CloseUnitSaleFixedAgreementsOnCustomerReturnInTxAsync(RetailDbContext db,
        Guid unitId, Guid actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var agreementIds = await db.ItemCommissionAgreements.AsNoTracking()
            .Where(a => a.UnitId == unitId
                && a.Basis == CommissionBasis.SaleFixedAmount
                && a.Status == CommissionAgreementStatus.Active)
            .OrderBy(a => a.Id)
            .Select(a => a.Id)
            .ToArrayAsync(cancellationToken);
        if (agreementIds.Length == 0) return;

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM item_commission_agreements WHERE id = ANY({agreementIds}) ORDER BY id FOR UPDATE",
            cancellationToken);

        var agreements = await db.ItemCommissionAgreements
            .Where(a => agreementIds.Contains(a.Id) && a.Status == CommissionAgreementStatus.Active)
            .OrderBy(a => a.Id)
            .ToListAsync(cancellationToken);
        foreach (var ag in agreements)
        {
            ag.Status = CommissionAgreementStatus.Cancelled;
            ag.CancelledAtUtc = now;
            ag.CancelledByUserAccountId = actorId;
            ag.Notes = AppendReasonNote(ag.Notes, "Closed on customer return; not automatically renewed on resale.");
            ag.RowVersion++;
        }
    }

    // ── Payouts (Separate Manual Disbursement via Finance.Disburse) ──────────

    public async Task<CommissionPayoutView> PayoutBeneficiaryAsync(Guid beneficiaryId, CommissionPayoutRequest request,
        Guid actorId, CancellationToken cancellationToken = default)
    {
        var amount = decimal.Round(request.Amount, 2);
        if (amount <= 0m) throw new RetailException(400, "A positive payout amount is required.");
        var method = MoneyRules.KindForMethod(request.Method);
        var reference = OrderRules.Optional(request.Reference, CommissionRules.MaxReferenceLength, "Reference");
        var note = OrderRules.Optional(request.Note, CommissionRules.MaxNotesLength, "Note");
        var idempotencyKey = OrderRules.Optional(request.IdempotencyKey, CommissionRules.MaxIdempotencyKeyLength, "Idempotency key");
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var occurredOn = request.OccurredOn ?? BusinessDay.Of(now, businessZone);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM commission_beneficiaries WHERE id = {beneficiaryId} FOR UPDATE", cancellationToken);
            var beneficiary = await db.CommissionBeneficiaries.AsNoTracking()
                .SingleOrDefaultAsync(b => b.Id == beneficiaryId, cancellationToken)
                ?? throw new RetailException(404, "The commission beneficiary was not found.");

            if (idempotencyKey is not null)
            {
                var existingPayout = await db.CommissionPayouts.AsNoTracking()
                    .SingleOrDefaultAsync(p => p.BeneficiaryId == beneficiaryId && p.IdempotencyKey == idempotencyKey, cancellationToken);
                if (existingPayout is not null)
                {
                    EnsurePayoutIdempotencyMatch(existingPayout, amount, method, request.MoneyAccountId, request.OccurredOn);
                    await transaction.CommitAsync(cancellationToken);
                    return MapPayout(existingPayout, beneficiary.Name);
                }
            }

            var payableAccruals = await db.CommissionLedgerEntries
                .Where(e => e.BeneficiaryId == beneficiaryId
                    && e.EntryType == CommissionEntryType.Accrual
                    && e.Status == CommissionEntryStatus.Accrued
                    && e.Amount > e.PaidAmount)
                .OrderBy(e => e.CreatedAtUtc).ThenBy(e => e.Id)
                .ToListAsync(cancellationToken);

            var outstanding = decimal.Round(payableAccruals.Sum(e => e.Amount - e.PaidAmount), 2);
            if (amount > outstanding)
                throw new RetailException(400, "The commission payout exceeds the outstanding accrued balance.");

            var remaining = amount;
            foreach (var entry in payableAccruals)
            {
                if (remaining <= 0m) break;
                var open = decimal.Round(entry.Amount - entry.PaidAmount, 2);
                if (open <= 0m) continue;
                var applied = Math.Min(open, remaining);
                entry.PaidAmount = decimal.Round(entry.PaidAmount + applied, 2);
                remaining = decimal.Round(remaining - applied, 2);
                if (entry.PaidAmount >= entry.Amount)
                    entry.Status = CommissionEntryStatus.Paid;
            }

            var payoutId = Guid.CreateVersion7();
            var movementReference = reference ?? TrimToMax(beneficiary.Name, MoneyMovementReferenceMaxLength);
            var moneyAccountId = await MoneyLedger.PostOutAsync(db, request.MoneyAccountId, method,
                new MoneyEntry(MoneySource.CommissionPayout, payoutId, amount,
                    movementReference, note, occurredOn, actorId, now),
                cancellationToken, requireKindMatch: true);

            var payout = new CommissionPayout
            {
                Id = payoutId,
                BeneficiaryId = beneficiaryId,
                Amount = amount,
                Method = method,
                MoneyAccountId = moneyAccountId,
                OccurredOn = occurredOn,
                IdempotencyKey = idempotencyKey,
                Reference = reference,
                Note = note,
                ActorUserAccountId = actorId,
                CreatedAtUtc = now
            };
            db.CommissionPayouts.Add(payout);

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapPayout(payout, beneficiary.Name);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    // ── Beneficiary Statement & Independent Pagination (SQL Aggregates, Zero 500 Cap) ──

    public async Task<CommissionStatementView> GetBeneficiaryStatementAsync(Guid beneficiaryId, CommissionStatementQuery query,
        bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(query.From, query.To);
        var (entriesPage, entriesPageSize) = PageRequest.Of(query.EntriesPage, query.EntriesPageSize);
        var (payoutsPage, payoutsPageSize) = PageRequest.Of(query.PayoutsPage, query.PayoutsPageSize);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var beneficiary = await db.CommissionBeneficiaries.AsNoTracking()
            .SingleOrDefaultAsync(b => b.Id == beneficiaryId, cancellationToken)
            ?? throw new RetailException(404, "The commission beneficiary was not found.");

        await using var statementRead = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, cancellationToken);
        var entriesQuery = BuildStatementEntriesQuery(db, beneficiaryId, query);

        // Full-history SQL aggregation over ALL matching entries (never truncated by page size or Take(500)).
        var entryAgg = await entriesQuery
            .GroupBy(e => new { e.EntryType, e.Status })
            .Select(g => new
            {
                g.Key.EntryType,
                g.Key.Status,
                Count = g.Count(),
                AmountSum = g.Sum(x => (decimal?)x.Amount) ?? 0m,
                PaidSum = g.Sum(x => (decimal?)x.PaidAmount) ?? 0m,
                OutstandingSum = g.Sum(x => (decimal?)(x.Amount > x.PaidAmount ? x.Amount - x.PaidAmount : 0m)) ?? 0m,
                ReversedPaidSum = g.Sum(x => (decimal?)x.ReversedPaidAmount) ?? 0m
            })
            .ToListAsync(cancellationToken);

        var entriesTotalCount = entryAgg.Sum(x => x.Count);
        var accruedTotal = decimal.Round(entryAgg.Where(x => x.EntryType == CommissionEntryType.Accrual).Sum(x => x.AmountSum), 2);
        var paidTotal = decimal.Round(entryAgg.Where(x => x.EntryType == CommissionEntryType.Accrual).Sum(x => x.PaidSum), 2);
        var outstandingTotal = decimal.Round(entryAgg
            .Where(x => x.EntryType == CommissionEntryType.Accrual && x.Status == CommissionEntryStatus.Accrued)
            .Sum(x => x.OutstandingSum), 2);
        var totalReversedAccrual = decimal.Round(entryAgg
            .Where(x => x.EntryType == CommissionEntryType.Reversal)
            .Sum(x => -x.AmountSum), 2);
        var pendingReviewTotal = decimal.Round(entryAgg
            .Where(x => x.EntryType == CommissionEntryType.Reversal && x.Status == CommissionEntryStatus.ReversedAfterPayoutReview)
            .Sum(x => x.ReversedPaidSum), 2);
        var reversedTotal = decimal.Round(Math.Max(0m, totalReversedAccrual - pendingReviewTotal), 2);

        // True unfiltered payable balance across the beneficiary's entire ledger (always reflects what can be disbursed now).
        var payableBalance = decimal.Round(await db.CommissionLedgerEntries.AsNoTracking()
            .Where(e => e.BeneficiaryId == beneficiaryId
                && e.EntryType == CommissionEntryType.Accrual
                && e.Status == CommissionEntryStatus.Accrued
                && e.Amount > e.PaidAmount)
            .SumAsync(e => (decimal?)(e.Amount - e.PaidAmount), cancellationToken) ?? 0m, 2);

        var entries = entriesTotalCount == 0
            ? []
            : await entriesQuery
                .OrderByDescending(e => e.CreatedAtUtc).ThenByDescending(e => e.Id)
                .Skip((entriesPage - 1) * entriesPageSize).Take(entriesPageSize)
                .ToListAsync(cancellationToken);

        var recovered = await RecoveriesForPageAsync(db, entries, cancellationToken);
        var unitMeta = await LoadUnitMetaAsync(db, entries.Select(e => e.UnitId), cancellationToken);

        var recoveredTotal = await db.MoneyMovements.AsNoTracking()
            .Where(m => m.CommissionReversalId != null && entriesQuery.Any(e => e.Id == m.CommissionReversalId))
            .SumAsync(m => m.Amount, cancellationToken);
        pendingReviewTotal = Math.Max(0m, pendingReviewTotal - recoveredTotal);
        var payoutsQuery = BuildPayoutsQuery(db, beneficiaryId, query.From, query.To);
        var payoutAgg = await payoutsQuery
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                Total = g.Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .SingleOrDefaultAsync(cancellationToken);
        var payoutsTotalCount = payoutAgg?.Count ?? 0;
        var payoutsTotalAmount = decimal.Round(payoutAgg?.Total ?? 0m, 2);

        var payouts = payoutsTotalCount == 0
            ? []
            : await payoutsQuery
                .OrderByDescending(p => p.OccurredOn).ThenByDescending(p => p.CreatedAtUtc).ThenByDescending(p => p.Id)
                .Skip((payoutsPage - 1) * payoutsPageSize).Take(payoutsPageSize)
                .ToListAsync(cancellationToken);

        var mappedEntries = entries.Select(e =>
        {
            var meta = e.UnitId is Guid uid && unitMeta.TryGetValue(uid, out var info) ? info : default;
            return MapLedgerEntry(e, beneficiary.Name, includeCosts, recovered.GetValueOrDefault(e.Id), itemCode: meta.Code, itemName: meta.Name);
        }).ToList();

        return new CommissionStatementView(
            MapBeneficiary(beneficiary),
            accruedTotal,
            paidTotal,
            reversedTotal,
            outstandingTotal,
            pendingReviewTotal,
            mappedEntries,
            payouts.Select(p => MapPayout(p, beneficiary.Name)).ToList(),
            TotalReversedAccrual: totalReversedAccrual,
            PayableBalance: payableBalance,
            PayoutsTotalAmount: payoutsTotalAmount,
            EntriesPage: entriesPage,
            EntriesPageSize: entriesPageSize,
            EntriesTotalCount: entriesTotalCount,
            EntriesHasMore: (long)entriesPage * entriesPageSize < entriesTotalCount,
            PayoutsPage: payoutsPage,
            PayoutsPageSize: payoutsPageSize,
            PayoutsTotalCount: payoutsTotalCount,
            PayoutsHasMore: (long)payoutsPage * payoutsPageSize < payoutsTotalCount,
            TotalsComplete: true, RecoveredTotal: recoveredTotal);
    }

    /// <summary>Independent server-paginated ledger entries for a beneficiary.</summary>
    public async Task<PagedResult<CommissionLedgerEntryView>> ListBeneficiaryEntriesPagedAsync(Guid beneficiaryId,
        CommissionStatementQuery query, bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(query.From, query.To);
        var (page, pageSize) = PageRequest.Of(query.EntriesPage, query.EntriesPageSize);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var beneficiaryName = await db.CommissionBeneficiaries.AsNoTracking()
            .Where(b => b.Id == beneficiaryId)
            .Select(b => b.Name)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new RetailException(404, "The commission beneficiary was not found.");

        await using var statementRead = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, cancellationToken);
        var entriesQuery = BuildStatementEntriesQuery(db, beneficiaryId, query);
        var total = await entriesQuery.CountAsync(cancellationToken);
        if (total == 0) return new PagedResult<CommissionLedgerEntryView>([], page, pageSize, 0);

        var entries = await entriesQuery
            .OrderByDescending(e => e.CreatedAtUtc).ThenByDescending(e => e.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(cancellationToken);

        var recovered = await RecoveriesForPageAsync(db, entries, cancellationToken);
        var unitMeta = await LoadUnitMetaAsync(db, entries.Select(e => e.UnitId), cancellationToken);
        var items = entries.Select(e =>
        {
            var meta = e.UnitId is Guid uid && unitMeta.TryGetValue(uid, out var info) ? info : default;
            return MapLedgerEntry(e, beneficiaryName, includeCosts, recovered.GetValueOrDefault(e.Id), itemCode: meta.Code, itemName: meta.Name);
        }).ToList();

        return new PagedResult<CommissionLedgerEntryView>(items, page, pageSize, total);
    }

    /// <summary>Independent server-paginated payouts for a beneficiary.</summary>
    public async Task<PagedResult<CommissionPayoutView>> ListBeneficiaryPayoutsPagedAsync(Guid beneficiaryId,
        DateOnly? from = null, DateOnly? to = null, int page = 1, int pageSize = 50, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(from, to);
        var (normalizedPage, normalizedPageSize) = PageRequest.Of(page, pageSize);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var beneficiaryName = await db.CommissionBeneficiaries.AsNoTracking()
            .Where(b => b.Id == beneficiaryId)
            .Select(b => b.Name)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new RetailException(404, "The commission beneficiary was not found.");

        var payoutsQuery = BuildPayoutsQuery(db, beneficiaryId, from, to);
        var total = await payoutsQuery.CountAsync(cancellationToken);
        if (total == 0) return new PagedResult<CommissionPayoutView>([], normalizedPage, normalizedPageSize, 0);

        var payouts = await payoutsQuery
            .OrderByDescending(p => p.OccurredOn).ThenByDescending(p => p.CreatedAtUtc).ThenByDescending(p => p.Id)
            .Skip((normalizedPage - 1) * normalizedPageSize).Take(normalizedPageSize)
            .ToListAsync(cancellationToken);

        return new PagedResult<CommissionPayoutView>(
            payouts.Select(p => MapPayout(p, beneficiaryName)).ToList(),
            normalizedPage, normalizedPageSize, total);
    }

    // ── Query & Validation Helpers ───────────────────────────────────────────

    private static IQueryable<ItemCommissionAgreement> FilterAgreements(RetailDbContext db, Guid? beneficiaryId, Guid? purchaseId,
        Guid? purchaseLineId, Guid? unitId, string? status)
    {
        var query = db.ItemCommissionAgreements.AsNoTracking();
        if (beneficiaryId is Guid bid) query = query.Where(a => a.BeneficiaryId == bid);
        if (purchaseId is Guid pid) query = query.Where(a => a.PurchaseId == pid);
        if (purchaseLineId is Guid plid) query = query.Where(a => a.PurchaseLineId == plid);
        if (unitId is Guid uid) query = query.Where(a => a.UnitId == uid);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalized = CommissionRules.ValidateAgreementStatus(status);
            query = query.Where(a => a.Status == normalized);
        }
        return query;
    }

    private IQueryable<CommissionLedgerEntry> BuildStatementEntriesQuery(RetailDbContext db, Guid beneficiaryId, CommissionStatementQuery query)
    {
        var entriesQuery = db.CommissionLedgerEntries.AsNoTracking().Where(e => e.BeneficiaryId == beneficiaryId);
        if (query.AgreementId is Guid aid) entriesQuery = entriesQuery.Where(e => e.AgreementId == aid);
        if (query.UnitId is Guid uid) entriesQuery = entriesQuery.Where(e => e.UnitId == uid);
        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            var normalized = CommissionRules.ValidateEntryStatus(query.Status);
            entriesQuery = entriesQuery.Where(e => e.Status == normalized);
        }
        if (query.From is DateOnly from)
        {
            var (fromUtc, _) = BusinessDay.Range(from, from, businessZone);
            entriesQuery = entriesQuery.Where(e => e.CreatedAtUtc >= fromUtc);
        }
        if (query.To is DateOnly to)
        {
            var (_, toUtc) = BusinessDay.Range(to, to, businessZone);
            entriesQuery = entriesQuery.Where(e => e.CreatedAtUtc < toUtc);
        }
        return entriesQuery;
    }

    private static IQueryable<CommissionPayout> BuildPayoutsQuery(RetailDbContext db, Guid beneficiaryId, DateOnly? from, DateOnly? to)
    {
        var payoutsQuery = db.CommissionPayouts.AsNoTracking().Where(p => p.BeneficiaryId == beneficiaryId);
        if (from is DateOnly pFrom) payoutsQuery = payoutsQuery.Where(p => p.OccurredOn >= pFrom);
        if (to is DateOnly pTo) payoutsQuery = payoutsQuery.Where(p => p.OccurredOn <= pTo);
        return payoutsQuery;
    }

    private static void ValidateDateRange(DateOnly? from, DateOnly? to)
    {
        if (from is DateOnly f && to is DateOnly t && t < f)
            throw new RetailException(400, "The end date cannot be earlier than the start date.");
    }

    private static async Task<Dictionary<Guid, (string Code, string Name)>> LoadUnitMetaAsync(RetailDbContext db,
        IEnumerable<Guid?> unitIds, CancellationToken cancellationToken)
    {
        var distinct = unitIds.OfType<Guid>().Distinct().ToList();
        if (distinct.Count == 0) return new Dictionary<Guid, (string Code, string Name)>();
        return await db.Units.AsNoTracking()
            .Where(u => distinct.Contains(u.Id))
            .Select(u => new { u.Id, Code = u.StockItem.Code, u.Name })
            .ToDictionaryAsync(u => u.Id, u => (u.Code, u.Name), cancellationToken);
    }

    private static async Task<ItemCommissionAgreementView> LoadMappedAgreementAsync(RetailDbContext db, ItemCommissionAgreement agreement,
        bool includeCosts, CancellationToken cancellationToken)
    {
        var beneficiary = await db.CommissionBeneficiaries.AsNoTracking()
            .SingleAsync(b => b.Id == agreement.BeneficiaryId, cancellationToken);
        string? itemCode = null;
        string? itemName = null;
        if (agreement.UnitId is Guid uid)
        {
            var meta = await db.Units.AsNoTracking()
                .Where(u => u.Id == uid)
                .Select(u => new { Code = u.StockItem.Code, u.Name })
                .SingleOrDefaultAsync(cancellationToken);
            if (meta is not null) { itemCode = meta.Code; itemName = meta.Name; }
        }
        return MapAgreement(agreement, beneficiary.Name, beneficiary.Kind, includeCosts, itemCode: itemCode, itemName: itemName);
    }

    private static void EnsureBeneficiaryIdempotencyMatch(CommissionBeneficiary existing, string kind, string name, string? phone,
        Guid? userAccountId, bool isActive)
    {
        if (!string.Equals(existing.Kind, kind, StringComparison.Ordinal)
            || !string.Equals(existing.Name, name, StringComparison.Ordinal)
            || !string.Equals(existing.Phone, phone, StringComparison.Ordinal)
            || existing.UserAccountId != userAccountId
            || existing.IsActive != isActive)
        {
            throw IdempotencyConflict("This idempotency key was already used with different beneficiary details.");
        }
    }

    private static void EnsureAgreementIdempotencyMatch(ItemCommissionAgreement existing, ItemCommissionAgreementRequest request,
        string basis, decimal? rate, decimal? fixedAmt)
    {
        if (existing.BeneficiaryId != request.BeneficiaryId
            || !string.Equals(existing.Basis, basis, StringComparison.Ordinal)
            || existing.RatePercent != rate
            || existing.FixedAmount != fixedAmt
            || existing.UnitId != request.UnitId
            || (request.PurchaseId is Guid rpid && existing.PurchaseId != rpid)
            || (request.PurchaseLineId is Guid rplid && existing.PurchaseLineId != rplid))
        {
            throw IdempotencyConflict("This idempotency key was already used with different agreement details.");
        }
    }

    private static void EnsurePayoutIdempotencyMatch(CommissionPayout existing, decimal amount, string method,
        Guid? requestedMoneyAccountId, DateOnly? requestedOccurredOn)
    {
        if (existing.Amount != amount
            || !string.Equals(existing.Method, method, StringComparison.Ordinal)
            || (requestedMoneyAccountId is Guid reqAccount && existing.MoneyAccountId != reqAccount)
            || (requestedOccurredOn is DateOnly reqDate && existing.OccurredOn != reqDate))
        {
            throw IdempotencyConflict("This idempotency key was already used with different payout details.");
        }
    }

    private static RetailException IdempotencyConflict(string message) =>
        new(409, message, extensions: new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });

    private static string TrimToMax(string value, int maxLength) =>
        value.Length <= maxLength ? value : value[..maxLength];

    private static string AppendReasonNote(string? existing, string reason)
    {
        var cleanReason = reason.Trim();
        var combined = string.IsNullOrWhiteSpace(existing) ? cleanReason : $"{existing.Trim()} | {cleanReason}";
        return TrimToMax(combined, CommissionRules.MaxNotesLength);
    }

    private static CommissionBeneficiaryView MapBeneficiary(CommissionBeneficiary b) =>
        new(b.Id, b.Kind, b.Name, b.Phone, b.UserAccountId, b.IsActive, b.Notes, b.CreatedAtUtc, b.UpdatedAtUtc, b.RowVersion);

    private static ItemCommissionAgreementView MapAgreement(ItemCommissionAgreement a, string beneficiaryName, string beneficiaryKind,
        bool includeCosts, string? purchaseCode = null, string? itemCode = null, string? itemName = null)
    {
        var hideRate = !includeCosts && CommissionRules.ExposesCostOrProfit(a.Basis);
        return new ItemCommissionAgreementView(
            a.Id, a.BeneficiaryId, beneficiaryName, beneficiaryKind, a.PurchaseId, a.PurchaseLineId, a.UnitId,
            a.Basis, CommissionRules.AccrualTriggerFor(a.Basis),
            hideRate ? null : a.RatePercent, a.FixedAmount, a.Status, a.Notes,
            a.CreatedByUserAccountId, a.CreatedAtUtc, a.CancelledAtUtc, a.RowVersion,
            hideRate ? AgreementRateRedacted : EmptyRedacted,
            PurchaseCode: purchaseCode,
            ItemCode: itemCode,
            ItemName: itemName,
            AgreementReference: CommissionRules.FormatAgreementReference(a.Id));
    }

    private static CommissionLedgerEntryView MapLedgerEntry(CommissionLedgerEntry e, string beneficiaryName, bool includeCosts, decimal recovered,
        string? purchaseCode = null, string? itemCode = null, string? itemName = null)
    {
        var hideCost = !includeCosts && CommissionRules.ExposesCostOrProfit(e.Basis);
        var isReversal = e.EntryType == CommissionEntryType.Reversal;
        var reversedPaid = isReversal ? decimal.Round(Math.Max(0m, e.ReversedPaidAmount), 2) : 0m;
        var reversedUnpaid = isReversal ? decimal.Round(Math.Max(0m, -e.Amount - reversedPaid), 2) : 0m;
        return new CommissionLedgerEntryView(
            e.Id, e.AgreementId, e.BeneficiaryId, beneficiaryName, e.UnitId, e.PurchaseId, e.PurchaseLineId, e.OrderId,
            e.Basis, hideCost ? null : e.BasisAmount, hideCost ? null : e.RatePercent, e.FixedAmount,
            e.Amount, e.PaidAmount, e.EntryType, e.Status, e.SourceEventType, e.SourceEventId, e.ReversedEntryId,
            e.Note, e.ActorUserAccountId, e.CreatedAtUtc,
            hideCost ? LedgerCostRedacted : EmptyRedacted,
            RecoveredAmount: recovered,
            RecoverableAmount: isReversal && e.Status == CommissionEntryStatus.ReversedAfterPayoutReview
                ? Math.Max(0m, reversedPaid - recovered) : 0m,
            ReversedPaidAmount: reversedPaid,
            ReversedUnpaidAmount: reversedUnpaid,
            PurchaseCode: purchaseCode,
            ItemCode: itemCode,
            ItemName: itemName,
            AgreementReference: CommissionRules.FormatAgreementReference(e.AgreementId));
    }

    private static CommissionPayoutView MapPayout(CommissionPayout p, string beneficiaryName) =>
        new(p.Id, p.BeneficiaryId, beneficiaryName, p.Amount, p.Method, p.MoneyAccountId, p.OccurredOn,
            p.Reference, p.Note, p.ActorUserAccountId, p.CreatedAtUtc);
}
