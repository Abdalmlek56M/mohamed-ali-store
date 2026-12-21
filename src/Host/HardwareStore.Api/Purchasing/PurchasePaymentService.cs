using System.Security.Cryptography;
using System.Text;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

public sealed record PurchasePaymentRequest(decimal Amount, string? Method, long RowVersion,
    Guid? MoneyAccountId = null, string? Reference = null, string? Note = null, string? IdempotencyKey = null);

/// <summary>
/// Pays the seller of a received purchase what is still owed. It spans Purchasing (what is owed and payment ledger)
/// and Retail (the money account), so it lives in Host like the receipt (architecture decision 11).
/// Uses per-purchase advisory locking, deterministic paymentId for idempotency keys, payload-conflict detection,
/// and tracked vault compensation to prevent duplicate cash outflows under concurrent retries.
/// </summary>
public sealed class PurchasePaymentService(PurchaseService purchases, MoneyAccountService money, TimeProvider timeProvider, TimeZoneInfo businessZone,
    ILogger<PurchasePaymentService>? logger = null)
{
    private readonly ILogger<PurchasePaymentService> _logger = logger ?? NullLogger<PurchasePaymentService>.Instance;

    public async Task<PurchaseView> PayAsync(Guid purchaseId, PurchasePaymentRequest request, Guid actorId, CancellationToken cancellationToken,
        bool canPostBill = true, bool includeCosts = true, bool includeSerials = true)
    {
        var idempotencyKey = OptionalText(request.IdempotencyKey, 128, "Idempotency key");
        var reference = OptionalText(request.Reference, 120, "Reference");
        var note = OptionalText(request.Note, 500, "Note");
        var amount = decimal.Round(request.Amount, 2);
        if (amount <= 0) throw new PurchasingException(400, "The payment must be more than zero.");
        var method = string.IsNullOrWhiteSpace(request.Method) ? PurchasePaymentMethod.Cash : request.Method.Trim();
        if (method is not (PurchasePaymentMethod.Cash or PurchasePaymentMethod.InstaPay or PurchasePaymentMethod.Wallet or PurchasePaymentMethod.BankTransfer))
            throw new PurchasingException(400, "The payment method must be Cash, InstaPay, Wallet or BankTransfer.");

        await using var _ = await purchases.AcquireCoordinationLockAsync(purchaseId, cancellationToken);

        if (idempotencyKey is not null)
        {
            var existing = await purchases.FindPaymentByIdempotencyKeyAsync(purchaseId, idempotencyKey, cancellationToken);
            if (existing is not null)
            {
                if (existing.Amount != amount
                    || !string.Equals(existing.Method, method, StringComparison.Ordinal)
                    || (request.MoneyAccountId is Guid reqAccount && existing.MoneyAccountId != reqAccount))
                {
                    throw new PurchasingException(409,
                        "This idempotency key was already used with different payment details.",
                        new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                }
                return await purchases.GetAsync(purchaseId, cancellationToken, includeCosts, includeSerials);
            }
        }

        var purchase = await purchases.GetAsync(purchaseId, cancellationToken, includeCosts: true, includeSerials: true);
        if (purchase.RowVersion != request.RowVersion) throw new PurchasingException(409, "The purchase was changed by another user.");
        if (!PurchaseStatus.IsReceivedOrPartial(purchase.Status)) throw new PurchasingException(409, "Only a received purchase takes payments.");
        if (!purchase.IsBillPosted && !canPostBill)
        {
            throw new PurchasingException(403,
                "This purchase bill must be posted before disbursement. Posting requires Purchasing.PostBill.",
                new Dictionary<string, object?>
                {
                    ["code"] = "BILL_POSTING_REQUIRED",
                    ["action"] = "purchase.post_bill",
                    ["requiredPermissions"] = new[] { "Purchasing.PostBill" },
                    ["missingPermissions"] = new[] { "Purchasing.PostBill" }
                });
        }
        if (amount > (purchase.Remaining ?? 0m)) throw new PurchasingException(400, "The payment is more than what is still owed to the seller.");

        // Derive a deterministic paymentId from (purchaseId, idempotencyKey) so MoneyMovements' unique (source, source_id)
        // index guarantees at most one vault outflow even if a prior request crashed after paying Retail.
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var day = BusinessDay.Of(now, businessZone);
        var paymentId = idempotencyKey is not null ? DeterministicPaymentId(purchaseId, idempotencyKey) : Guid.CreateVersion7();

        var (usedAccountId, postedNow) = await money.PaySellerTrackedAsync(paymentId, purchase.Code, method, amount, day, actorId,
            cancellationToken, request.MoneyAccountId, note);
        try
        {
            var (updatedPurchase, recordedNow) = await purchases.RecordPaymentTrackedAsync(purchaseId,
                new PurchasePaymentRecord(paymentId, method, usedAccountId, amount, day, now, actorId,
                    IsAdvance: false, IdempotencyKey: idempotencyKey, Reference: reference, Note: note),
                request.RowVersion, autoPostBill: canPostBill, includeCosts, includeSerials,
                requestedMoneyAccountId: request.MoneyAccountId, cancellationToken: cancellationToken);
            if (postedNow && !recordedNow)
            {
                try { await money.CompensatePurchaseOutflowAsync(paymentId, purchase.Code, amount, day, actorId, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not reverse duplicate purchase payment {PaymentId} for {PurchaseCode}.", paymentId, purchase.Code); }
            }
            return updatedPurchase;
        }
        catch
        {
            if (postedNow)
            {
                try { await money.CompensatePurchaseOutflowAsync(paymentId, purchase.Code, amount, day, actorId, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not reverse purchase payment {PaymentId} for {PurchaseCode}.", paymentId, purchase.Code); }
            }
            throw;
        }
    }

    private static Guid DeterministicPaymentId(Guid purchaseId, string idempotencyKey)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"purchase-payment:{purchaseId:N}:{idempotencyKey}"));
        return new Guid(hash.AsSpan(0, 16));
    }

    private static string? OptionalText(string? value, int maxLength, string label)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var clean = value.Trim();
        return clean.Length <= maxLength ? clean : throw new PurchasingException(400, $"{label} is too long (at most {maxLength} characters).");
    }
}
