using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

/// <summary>
/// Cross-module coordinator between Purchasing and Retail direct item commissions (FUT-07).
/// Serializes draft updates/cancellations and agreement creation/cancellation per purchase via PostgreSQL advisory locks,
/// validates cross-module line/purchase/unit ownership, auto-cancels agreements when drafts or unreceived lines are cancelled,
/// and batch-enriches human-readable PO codes and line item names (zero N+1).
/// </summary>
public sealed class PurchaseCommissionCoordinator(PurchaseService purchases, CommissionService commissions,
    ILogger<PurchaseCommissionCoordinator>? logger = null)
{
    private readonly ILogger<PurchaseCommissionCoordinator> _logger = logger ?? NullLogger<PurchaseCommissionCoordinator>.Instance;

    public async Task<PurchaseView> UpdateDraftAsync(Guid purchaseId, PurchaseRequest request,
        bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default)
    {
        await using var _ = await purchases.AcquireCoordinationLockAsync(purchaseId, cancellationToken);
        var current = await purchases.GetAsync(purchaseId, cancellationToken, includeCosts: false, includeSerials: false);
        var lineIds = current.Lines.Select(l => l.Id).ToList();
        var lockedLineIds = await commissions.GetActiveAgreementLineIdsForPurchaseAsync(purchaseId, lineIds, cancellationToken);
        return await purchases.UpdateAsync(purchaseId, request, cancellationToken, includeCosts, includeSerials, lockedLineIds);
    }

    public async Task<PurchaseView> CancelDraftAsync(Guid purchaseId, long rowVersion, Guid actorId,
        bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default)
    {
        await using var _ = await purchases.AcquireCoordinationLockAsync(purchaseId, cancellationToken);
        var cancelled = await purchases.CancelAsync(purchaseId, rowVersion, cancellationToken, includeCosts, includeSerials);
        var lineIds = cancelled.Lines.Select(l => l.Id).ToList();
        try
        {
            await commissions.CancelActiveForPurchaseLinesAsync(purchaseId, lineIds, actorId,
                $"Auto-cancelled because draft purchase {cancelled.Code} was cancelled.",
                lineLevelOnly: false, cancellationToken: cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogCritical(ex, "Draft purchase {PurchaseId} ({PurchaseCode}) was cancelled, but auto-cancelling linked commission agreements failed.",
                purchaseId, cancelled.Code);
            throw;
        }
        return cancelled;
    }

    public async Task<PurchaseView> CancelRemainingAsync(Guid purchaseId, long rowVersion, Guid actorId,
        bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default)
    {
        await using var _ = await purchases.AcquireCoordinationLockAsync(purchaseId, cancellationToken);
        var updated = await purchases.CancelRemainingAsync(purchaseId, rowVersion, actorId, cancellationToken, includeCosts, includeSerials);
        var neverReceivedLineIds = updated.Lines.Where(l => l.ReceivedQuantity == 0).Select(l => l.Id).ToList();
        if (neverReceivedLineIds.Count > 0)
        {
            try
            {
                await commissions.CancelActiveForPurchaseLinesAsync(purchaseId, neverReceivedLineIds, actorId,
                    $"Auto-cancelled because unreceived quantities on purchase {updated.Code} were cancelled.",
                    lineLevelOnly: true, cancellationToken: cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogCritical(ex, "Cancelled remaining quantities on purchase {PurchaseId} ({PurchaseCode}), but auto-cancelling unreceived line agreements failed.",
                    purchaseId, updated.Code);
                throw;
            }
        }
        return updated;
    }

    public async Task<ItemCommissionAgreementView> CreateAgreementAsync(ItemCommissionAgreementRequest request, Guid actorId,
        bool includeCosts, CancellationToken cancellationToken = default)
    {
        if (request.PurchaseLineId is null && request.UnitId is null)
            throw new RetailException(400, "A commission agreement must reference a purchase line or a unit.");

        // Check idempotency replay before locking/checking mutable purchase state so network retries after receipt/cancel still succeed.
        var replayed = await commissions.FindAgreementByIdempotencyKeyAsync(request, includeCosts, cancellationToken);
        if (replayed is not null)
            return (await EnrichAgreementsAsync([replayed], cancellationToken))[0];

        var (basis, _, _) = CommissionRules.ValidateBasisAndTerms(request.Basis, request.RatePercent, request.FixedAmount);

        // Determine owning purchase id so we serialize with concurrent draft edits, cancels, and receipts on the same purchase.
        Guid? lockPurchaseId = request.PurchaseId;
        if (lockPurchaseId is null && request.PurchaseLineId is Guid initialLineId)
            lockPurchaseId = (await purchases.GetLineForCommissionAsync(initialLineId, cancellationToken))?.PurchaseId;
        if (lockPurchaseId is null && request.UnitId is Guid initialUnitId)
            lockPurchaseId = (await commissions.FindUnitOwnershipForCommissionAsync(initialUnitId, cancellationToken))?.PurchaseId;

        await using var _ = lockPurchaseId is Guid lpid
            ? await purchases.AcquireCoordinationLockAsync(lpid, cancellationToken)
            : null;

        // Re-check idempotency inside lock in case a concurrent same-key request completed while waiting.
        var racedReplay = await commissions.FindAgreementByIdempotencyKeyAsync(request, includeCosts, cancellationToken);
        if (racedReplay is not null)
            return (await EnrichAgreementsAsync([racedReplay], cancellationToken))[0];

        Guid? canonicalPurchaseId = request.PurchaseId;
        Guid? canonicalLineId = request.PurchaseLineId;

        if (request.UnitId is Guid unitId)
        {
            var unit = await commissions.FindUnitOwnershipForCommissionAsync(unitId, cancellationToken)
                ?? throw new RetailException(404, "The inventory unit was not found.");
            if (request.PurchaseLineId is Guid reqPlid && unit.PurchaseLineId != reqPlid)
                throw new RetailException(400, "The selected unit does not belong to the chosen purchase line.");
            if (request.PurchaseId is Guid reqPid && (unit.PurchaseId is null || unit.PurchaseId != reqPid))
                throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");
            canonicalPurchaseId ??= unit.PurchaseId;
            canonicalLineId ??= unit.PurchaseLineId;
        }

        if (canonicalLineId is Guid lineId)
        {
            var lineInfo = await purchases.GetLineForCommissionAsync(lineId, cancellationToken)
                ?? throw new RetailException(404, "The purchase line was not found.");
            if (canonicalPurchaseId is Guid reqPid && reqPid != lineInfo.PurchaseId)
                throw new RetailException(400, "The selected line does not belong to this purchase.");
            canonicalPurchaseId = lineInfo.PurchaseId;

            if (request.PurchaseRowVersion is long expectedVersion && lineInfo.PurchaseRowVersion != expectedVersion)
                throw new PurchasingException(409, "The purchase was changed by another user.");
            if (lineInfo.PurchaseStatus == PurchaseStatus.Cancelled)
                throw new RetailException(409, "Cannot attach a commission agreement to a cancelled purchase.");

            if (request.UnitId is null)
            {
                if (basis == CommissionBasis.PurchaseNetPercent && lineInfo.RemainingQuantity <= 0)
                    throw new RetailException(409, "Cannot attach a purchase receipt commission to a line with no remaining receivable quantity.");
                if (lineInfo.ReceivedQuantity == 0 && lineInfo.RemainingQuantity <= 0)
                    throw new RetailException(409, "Cannot attach a commission agreement to a cancelled purchase line.");
            }
        }

        var created = await commissions.CreateAgreementAsync(
            request with { PurchaseId = canonicalPurchaseId, PurchaseLineId = canonicalLineId },
            actorId, includeCosts, cancellationToken);
        return (await EnrichAgreementsAsync([created], cancellationToken))[0];
    }

    public async Task<ItemCommissionAgreementView> CancelAgreementAsync(Guid agreementId, CommissionCancelAgreementRequest request,
        Guid actorId, bool includeCosts, CancellationToken cancellationToken = default)
    {
        var purchaseId = await commissions.GetAgreementPurchaseIdAsync(agreementId, cancellationToken);
        await using var _ = purchaseId is Guid pid
            ? await purchases.AcquireCoordinationLockAsync(pid, cancellationToken)
            : null;
        var cancelled = await commissions.CancelAgreementAsync(agreementId, request.RowVersion, actorId, includeCosts,
            cancellationToken, request.IdempotencyKey);
        return (await EnrichAgreementsAsync([cancelled], cancellationToken))[0];
    }

    public async Task<IReadOnlyList<ItemCommissionAgreementView>> ListAgreementsAsync(Guid? beneficiaryId, Guid? purchaseId,
        Guid? purchaseLineId, Guid? unitId, string? status, bool includeCosts, CancellationToken cancellationToken = default)
    {
        var list = await commissions.ListAgreementsAsync(beneficiaryId, purchaseId, purchaseLineId, unitId, status, includeCosts, cancellationToken);
        return await EnrichAgreementsAsync(list, cancellationToken);
    }

    public async Task<PagedResult<ItemCommissionAgreementView>> ListAgreementsPagedAsync(CommissionAgreementQuery query,
        bool includeCosts, CancellationToken cancellationToken = default)
    {
        var page = await commissions.ListAgreementsPagedAsync(query, includeCosts, cancellationToken);
        if (page.Items.Count == 0) return page;
        var enriched = await EnrichAgreementsAsync(page.Items, cancellationToken);
        return page with { Items = enriched };
    }

    public async Task<CommissionStatementView> GetStatementAsync(Guid beneficiaryId, CommissionStatementQuery query,
        bool includeCosts, CancellationToken cancellationToken = default)
    {
        var stmt = await commissions.GetBeneficiaryStatementAsync(beneficiaryId, query, includeCosts, cancellationToken);
        if (stmt.Entries.Count == 0) return stmt;
        var enriched = await EnrichEntriesAsync(stmt.Entries, cancellationToken);
        return stmt with { Entries = enriched };
    }

    public async Task<PagedResult<CommissionLedgerEntryView>> ListEntriesPagedAsync(Guid beneficiaryId, CommissionStatementQuery query,
        bool includeCosts, CancellationToken cancellationToken = default)
    {
        var page = await commissions.ListBeneficiaryEntriesPagedAsync(beneficiaryId, query, includeCosts, cancellationToken);
        if (page.Items.Count == 0) return page;
        var enriched = await EnrichEntriesAsync(page.Items, cancellationToken);
        return page with { Items = enriched };
    }

    private async Task<IReadOnlyList<ItemCommissionAgreementView>> EnrichAgreementsAsync(
        IReadOnlyList<ItemCommissionAgreementView> items, CancellationToken cancellationToken)
    {
        if (items.Count == 0) return items;
        var purchaseIds = items.Select(x => x.PurchaseId).OfType<Guid>().Distinct().ToList();
        var lineIds = items.Select(x => x.PurchaseLineId).OfType<Guid>().Distinct().ToList();
        if (purchaseIds.Count == 0 && lineIds.Count == 0) return items;

        var refs = await purchases.GetCommissionReferencesAsync(purchaseIds, lineIds, cancellationToken);
        return items.Select(item =>
        {
            var code = item.PurchaseId is Guid pid && refs.PurchaseCodes.TryGetValue(pid, out var c) ? c : item.PurchaseCode;
            var lineName = item.ItemName;
            if (lineName is null && item.PurchaseLineId is Guid plid && refs.Lines.TryGetValue(plid, out var lineInfo))
                lineName = lineInfo.ModelName;
            return item with { PurchaseCode = code, ItemName = lineName };
        }).ToList();
    }

    private async Task<IReadOnlyList<CommissionLedgerEntryView>> EnrichEntriesAsync(
        IReadOnlyList<CommissionLedgerEntryView> items, CancellationToken cancellationToken)
    {
        if (items.Count == 0) return items;
        var purchaseIds = items.Select(x => x.PurchaseId).OfType<Guid>().Distinct().ToList();
        var lineIds = items.Select(x => x.PurchaseLineId).OfType<Guid>().Distinct().ToList();
        if (purchaseIds.Count == 0 && lineIds.Count == 0) return items;

        var refs = await purchases.GetCommissionReferencesAsync(purchaseIds, lineIds, cancellationToken);
        return items.Select(item =>
        {
            var code = item.PurchaseId is Guid pid && refs.PurchaseCodes.TryGetValue(pid, out var c) ? c : item.PurchaseCode;
            var lineName = item.ItemName;
            if (lineName is null && item.PurchaseLineId is Guid plid && refs.Lines.TryGetValue(plid, out var lineInfo))
                lineName = lineInfo.ModelName;
            return item with { PurchaseCode = code, ItemName = lineName };
        }).ToList();
    }
}
