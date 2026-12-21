using HardwareStore.Common.Domain;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

/// <summary>Who a new build part was bought from and what was paid for it now (the rest stays owed to the seller).</summary>
public sealed record BuildPartSource(Guid SellerId, string? PaymentMethod, decimal PaidAmount, bool PayFromCash);

/// <summary>
/// A part bought for a build and added to it in one go: a one-line purchase from the seller is created and received (so the stock
/// item, the seller's debt and the money paid all exist like for any purchase), then the received unit joins the build. It spans
/// Purchasing, Retail stock, Retail money and the build, so it lives in Host (architecture decision 11).
/// </summary>
public sealed class BuildPartPurchaseService(PurchaseService purchases, PurchaseReceiptService receipts, AssemblyPartService parts,
    InventoryUnitService inventory, MoneyAccountService money, TimeProvider timeProvider, TimeZoneInfo businessZone,
    ILogger<BuildPartPurchaseService>? logger = null)
{
    private readonly ILogger<BuildPartPurchaseService> _logger = logger ?? NullLogger<BuildPartPurchaseService>.Instance;

    public async Task<AssemblyView> AddAsync(Guid assemblyId, long rowVersion, PurchaseLineRequest line, BuildPartSource source, bool includeCosts,
        Guid actorId, CancellationToken cancellationToken, bool canDisburse = true, bool includeSerials = false)
    {
        if (line.Quantity != 1) throw new PurchasingException(400, "A new build part is one piece.");
        // Money must not move for a part that cannot join the build, so the build is checked first.
        await parts.EnsureCanAddPartAsync(assemblyId, rowVersion, cancellationToken);
        var draft = await purchases.CreateAsync(new PurchaseRequest(source.SellerId, PurchaseKind.Parts, false, null, null, null,
            string.IsNullOrWhiteSpace(source.PaymentMethod) ? SellerPaymentMethod.Cash : source.PaymentMethod.Trim(), source.PaidAmount, 0m, null,
            [line], PayFromCash: source.PayFromCash), actorId, cancellationToken);

        PurchaseReceived received;
        try
        {
            received = await receipts.ReceiveAsync(draft.Id, actorId, cancellationToken,
                includeCosts: includeCosts, includeSerials: false, expectedRowVersion: draft.RowVersion, canDisburse: canDisburse);
        }
        catch
        {
            try { await purchases.CancelAsync(draft.Id, draft.RowVersion, CancellationToken.None); }
            catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not cancel draft purchase {PurchaseId} after receive failure.", draft.Id); }
            throw;
        }

        var unitId = received.Items.Items.Single().Units.Single().Id;
        try
        {
            return await parts.AddPartAsync(assemblyId, new AssemblyAddPartRequest(unitId, rowVersion), includeCosts, cancellationToken, includeSerials);
        }
        catch
        {
            await CompensateReceivedBuildPartAsync(received, decimal.Round(source.PaidAmount, 2), actorId);
            throw;
        }
    }

    private async Task CompensateReceivedBuildPartAsync(PurchaseReceived received, decimal paidAmount, Guid actorId)
    {
        var purchase = received.Purchase;
        if (paidAmount > 0 && purchase.PayFromCash && PurchaseRules.MoneyMethodOf(purchase.PaymentMethod) is not null)
        {
            try
            {
                var advancePaymentId = received.Batch?.Id ?? received.Items.ReceiptId;
                await money.CompensatePurchaseOutflowAsync(advancePaymentId, purchase.Code, paidAmount,
                    BusinessDay.Today(timeProvider, businessZone), actorId, CancellationToken.None);
            }
            catch (Exception ex)
            {
                _logger.LogCritical(ex, "Compensation failed: could not reverse cash outflow for build part purchase {PurchaseId}.", purchase.Id);
            }
        }
        try
        {
            var reverted = await purchases.RevertToDraftAsync(purchase.Id, purchase.RowVersion, CancellationToken.None);
            if (reverted is not null)
                await purchases.CancelAsync(reverted.Id, reverted.RowVersion, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogCritical(ex, "Compensation failed: could not revert and cancel build part purchase {PurchaseId}.", purchase.Id);
        }
        try
        {
            await inventory.RollbackUnreceivedReceiptAsync(received.Items.ReceiptId, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogCritical(ex, "Compensation failed: could not roll back receipt {ReceiptId} for build part purchase {PurchaseId}.", received.Items.ReceiptId, purchase.Id);
        }
    }
}
