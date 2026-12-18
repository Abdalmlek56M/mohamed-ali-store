using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;

/// <summary>
/// Coordinates a supplier purchase return across Purchasing (seller & purchase balance) and Retail (inventory unit & money account).
/// </summary>
public sealed class SupplierReturnCoordinator(SellerService sellers, PurchaseService purchases, SupplierReturnService returns)
{
    public async Task<SupplierReturnView> CreateAsync(SupplierReturnCreateRequest request, Guid actorId, bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        var seller = await sellers.GetAsync(request.SellerId, false, cancellationToken);
        string? purchaseCode = null;
        if (request.PurchaseId is Guid purchaseId)
        {
            var purchase = await purchases.GetAsync(purchaseId, cancellationToken);
            if (purchase.Seller.Id != seller.Id)
                throw new RetailException(400, "The selected purchase does not belong to this supplier.");
            if (purchase.Status != PurchaseStatus.Received)
                throw new RetailException(409, "Only a received purchase can have items returned.");
            purchaseCode = purchase.Code;
            if (string.Equals(request.Settlement?.Trim(), SupplierReturnSettlement.DeductFromOwed, StringComparison.Ordinal)
                && request.RefundAmount > purchase.Remaining)
            {
                throw new RetailException(400, $"Deduction ({request.RefundAmount:0.##}) cannot exceed the remaining owed on this purchase ({purchase.Remaining:0.##}).");
            }
        }
        else if (string.Equals(request.Settlement?.Trim(), SupplierReturnSettlement.DeductFromOwed, StringComparison.Ordinal))
        {
            throw new RetailException(400, "Select a purchase to deduct from its remaining balance.");
        }

        var (created, previousUnitStatus) = await returns.CreateTrackedAsync(new SupplierReturnCreateCommand(
            seller.Id, seller.Name, request.PurchaseId, purchaseCode, request.UnitId,
            request.ItemCode, request.ItemName, request.SerialNumber, request.Category,
            request.Settlement, request.RefundAmount, request.RefundAccountId,
            request.Reason, request.Notes), actorId, includeSerials, cancellationToken);

        if (created.Settlement == SupplierReturnSettlement.DeductFromOwed && created.PurchaseId is Guid pid && created.RefundAmount > 0)
        {
            try
            {
                await purchases.ApplyReturnDeductionAsync(pid, created.RefundAmount, cancellationToken);
            }
            catch
            {
                try { await returns.CompensateFailedDeductionAsync(created.Id, previousUnitStatus, CancellationToken.None); }
                catch { /* preserve original failure */ }
                throw;
            }
        }

        return created;
    }
}
