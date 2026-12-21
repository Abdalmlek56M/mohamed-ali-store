using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

/// <summary>
/// Coordinates a supplier purchase return across Purchasing (seller, purchase balance, and DEC-14 supplier credit ledger)
/// and Retail (inventory unit, money account, partner return settlement, and purchase commission reversal).
/// </summary>
public sealed class SupplierReturnCoordinator(SellerService sellers, PurchaseService purchases, SupplierReturnService returns,
    SupplierCreditService credits, ILogger<SupplierReturnCoordinator>? logger = null)
{
    private readonly ILogger<SupplierReturnCoordinator> _logger = logger ?? NullLogger<SupplierReturnCoordinator>.Instance;

    public async Task<SupplierReturnView> CreateAsync(SupplierReturnCreateRequest request, Guid actorId, bool includeSerials = true,
        CancellationToken cancellationToken = default, bool includeCosts = true)
    {
        var seller = await sellers.GetAsync(request.SellerId, false, cancellationToken);
        var settlement = SupplierReturnService.ValidateSettlement(request.Settlement);
        var roundedRefund = decimal.Round(request.RefundAmount, 2);
        if (string.Equals(settlement, SupplierReturnSettlement.CreditNote, StringComparison.Ordinal) && roundedRefund <= 0)
            throw new RetailException(400, "A credit note amount must be greater than zero.");

        Guid? unitPurchaseId = request.UnitId is Guid unitId
            ? await returns.FindUnitPurchaseIdAsync(unitId, cancellationToken)
            : null;
        if (request.UnitId is not null && request.PurchaseId is Guid explicitPurchaseId
            && (unitPurchaseId is null || unitPurchaseId != explicitPurchaseId))
        {
            throw new RetailException(400, "The selected unit does not belong to the chosen purchase.");
        }

        var effectivePurchaseId = request.PurchaseId ?? unitPurchaseId;
        string? purchaseCode = null;
        if (effectivePurchaseId is Guid purchaseId)
        {
            var purchase = await purchases.GetAsync(purchaseId, cancellationToken, includeCosts: true, includeSerials: true);
            if (purchase.Seller.Id != seller.Id)
                throw new RetailException(400, "The selected purchase does not belong to this supplier.");
            if (!PurchaseStatus.IsReceivedOrPartial(purchase.Status))
                throw new RetailException(409, "Only a received purchase can have items returned.");
            purchaseCode = purchase.Code;
            if (string.Equals(settlement, SupplierReturnSettlement.DeductFromOwed, StringComparison.Ordinal))
            {
                if (roundedRefund <= 0)
                    throw new RetailException(400, "The deduction must be more than zero.");
                var remaining = purchase.Remaining ?? 0m;
                if (roundedRefund > remaining)
                    throw new RetailException(400, $"Deduction ({roundedRefund:0.##}) cannot exceed the remaining owed on this purchase ({remaining:0.##}).");
            }
        }
        else if (string.Equals(settlement, SupplierReturnSettlement.DeductFromOwed, StringComparison.Ordinal))
        {
            throw new RetailException(400, "Select a purchase to deduct from its remaining balance.");
        }

        var (created, previousUnitStatus, recordedRefund) = await returns.CreateTrackedAsync(new SupplierReturnCreateCommand(
            seller.Id, seller.Name, effectivePurchaseId, purchaseCode, request.UnitId,
            request.ItemCode, request.ItemName, request.SerialNumber, request.Category,
            settlement, roundedRefund, request.RefundAccountId,
            request.Reason, request.Notes), actorId, includeSerials, cancellationToken, includeCosts);

        if (created.Settlement == SupplierReturnSettlement.DeductFromOwed && created.PurchaseId is Guid pid && recordedRefund > 0)
        {
            try
            {
                await purchases.ApplyReturnDeductionAsync(pid, recordedRefund, cancellationToken);
            }
            catch
            {
                try { await returns.CompensateFailedDeductionAsync(created.Id, previousUnitStatus, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not revert supplier return {ReturnId} after deduction failure.", created.Id); }
                throw;
            }
        }
        else if (created.Settlement == SupplierReturnSettlement.CreditNote && recordedRefund > 0)
        {
            try
            {
                await credits.IssueFromSupplierReturnAsync(seller.Id, created.Id, recordedRefund,
                    created.PurchaseCode ?? created.ItemCode, created.Reason, actorId, cancellationToken, includeCosts);
            }
            catch
            {
                try { await returns.CompensateFailedDeductionAsync(created.Id, previousUnitStatus, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not revert supplier return {ReturnId} after supplier credit issuance failure.", created.Id); }
                throw;
            }
        }

        return created;
    }
}
