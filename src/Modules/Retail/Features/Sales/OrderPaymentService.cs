using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Money received for an order (one or more methods), payment status changes and explicit payment waivers.
/// Every mutation locks the order row inside a transaction so concurrent payment/waiver updates cannot race.
/// </summary>
public sealed class OrderPaymentService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    /// <summary>Records money received; the order turns Paid once the payments cover its total.</summary>
    public async Task<OrderView> AddPaymentAsync(Guid id, OrderPaymentRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false, bool pickupCashOnly = false)
    {
        var idempotencyKey = OrderRules.OptionalIdempotencyKey(request.IdempotencyKey);
        var method = OrderRules.PaymentMethod(request.Method, OrderChannel.Store);
        if (pickupCashOnly && method != OrderPaymentMethod.Cash)
            throw new RetailException(403, "Collecting pickup cash only allows Cash payments.");
        OrderRules.ValidatePayment(request.Amount);
        var note = OrderRules.Optional(request.Note, 500, "Note");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (pickupCashOnly && order.FulfillmentMethod != OrderFulfillment.Pickup)
                throw new RetailException(403, "Collecting pickup cash is only allowed for store pickup orders.");
            if (idempotencyKey is not null)
            {
                var existing = order.Payments.SingleOrDefault(p => string.Equals(p.IdempotencyKey, idempotencyKey, StringComparison.Ordinal));
                if (existing is not null)
                {
                    if (existing.Amount != request.Amount
                        || !string.Equals(existing.Method, method, StringComparison.Ordinal)
                        || (request.MoneyAccountId is Guid reqAccountId && existing.MoneyAccountId != reqAccountId))
                    {
                        throw new RetailException(409, "This idempotency key was already used with different payment details.",
                            extensions: new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return OrderMapping.ToView(order, includeContact, includeCosts);
                }
            }
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            if (order.Status is OrderStatus.Cancelled or OrderStatus.Completed || order.PaymentStatus is PaymentStatus.Waived or PaymentStatus.Refunded)
                throw new RetailException(409, "This order cannot take payments.");
            await RecordAsync(db, order, method, request.MoneyAccountId, request.Amount,
                note, actorId, timeProvider.GetUtcNow().ToUniversalTime(), businessZone, cancellationToken, idempotencyKey);
            order.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Adds the payment to the order and the money to the account (the chosen one, else the first active account of the method kind).</summary>
    internal static async Task RecordAsync(RetailDbContext db, StoreOrder order, string method, Guid? accountId, decimal amount, string? note,
        Guid actorId, DateTimeOffset now, TimeZoneInfo zone, CancellationToken cancellationToken, string? idempotencyKey = null)
    {
        OrderRules.ValidatePayment(amount);
        if (amount > OrderRules.Remaining(order)) throw new RetailException(400, "The payment is more than what is left to pay.");
        var payment = new OrderPayment
        {
            Id = Guid.CreateVersion7(), OrderId = order.Id, Method = method, Amount = amount, Note = note,
            IdempotencyKey = idempotencyKey, ActorUserAccountId = actorId, CreatedAtUtc = now
        };
        var entry = new MoneyEntry(MoneySource.Sale, payment.Id, amount, order.Reference, note, BusinessDay.Of(now, zone), actorId, now);
        payment.MoneyAccountId = await MoneyLedger.PostInAsync(db, accountId, MoneyRules.KindForMethod(method), entry, cancellationToken, requireKindMatch: true);
        order.Payments.Add(payment);
        order.PaidAmount += amount;
        if (order.PaidAmount >= order.Total) order.PaymentStatus = PaymentStatus.Paid;
        order.UpdatedAtUtc = now;
        order.Events.Add(OrderMapping.Event($"Payment:{method}", $"{amount:0.##}", actorId, now));
    }

    public async Task<OrderView> UpdatePaymentAsync(Guid id, PaymentStatusRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        var next = request.PaymentStatus?.Trim();
        if (next is not (PaymentStatus.Unpaid or PaymentStatus.PendingVerification))
            throw new RetailException(400, "Record actual payments via Add Payment so the money account is updated. Waivers and refunds use their dedicated actions.");
        var notes = OrderRules.Optional(request.Notes, 2000, "Notes");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            if (order.PaymentStatus == PaymentStatus.Waived) throw new RetailException(409, "Payment was waived for this order.");
            if (order.PaymentStatus == PaymentStatus.Refunded) throw new RetailException(409, "A refunded order cannot change payment.");
            if (order.Status is OrderStatus.Cancelled) throw new RetailException(409, "A cancelled order cannot change payment.");
            if (order.Status == OrderStatus.Completed) throw new RetailException(409, "A closed order cannot change payment.");
            // Recorded payments are the truth: a fully paid order cannot be marked unpaid by a stale status form.
            if (order.PaidAmount >= order.Total)
                throw new RetailException(409, "The recorded payments already cover the order total.");
            if (next == order.PaymentStatus)
            {
                await transaction.CommitAsync(cancellationToken);
                return OrderMapping.ToView(order, includeContact, includeCosts);
            }
            order.PaymentStatus = next;
            order.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime(); order.RowVersion++;
            order.Events.Add(OrderMapping.Event($"Payment:{next}", notes, actorId, order.UpdatedAtUtc));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Drops only the deposit from what the customer must pay upfront (shipping stays); needs a reason, and is logged on the order.</summary>
    public async Task<OrderView> WaiveDepositAsync(Guid id, WaiveDepositRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        var reason = OrderRules.Optional(request.Reason, 500, "Waiver reason");
        if (reason is null || reason.Length < 5)
            throw new RetailException(400, "A waiver reason of at least 5 characters is required.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            OrderRules.EnsureDepositWaivable(order);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            order.UpfrontAmount -= order.DepositAmount;
            order.DepositAmount = 0m;
            order.UpdatedAtUtc = now; order.RowVersion++;
            order.Events.Add(OrderMapping.Event("Deposit:Waived", reason, actorId, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<OrderView> WaivePaymentAsync(Guid id, WaivePaymentRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        var reason = OrderRules.Optional(request.Reason, 500, "Waiver reason");
        if (reason is null || reason.Length < 5)
            throw new RetailException(400, "A waiver reason of at least 5 characters is required.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            OrderRules.EnsurePaymentWaivable(order);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            order.PaymentRequired = false;
            order.PaymentStatus = PaymentStatus.Waived;
            order.PaymentWaivedAtUtc = now;
            order.PaymentWaivedByUserAccountId = actorId;
            order.PaymentWaiverReason = reason;
            order.UpdatedAtUtc = now; order.RowVersion++;
            order.Events.Add(OrderMapping.Event("Payment:Waived", reason, actorId, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Disburses the full remaining net-collected balance (<c>PaidAmount - RefundedAmount</c>) from an explicit active
    /// money account before delivery so a paid open order can be cancelled cleanly (P06-DEC-02).
    /// Server-computed amount only; supports idempotent retry even after the order is subsequently cancelled.
    /// </summary>
    public async Task<OrderView> PreDeliveryRefundAsync(Guid id, PreDeliveryRefundRequest request, Guid actorId,
        CancellationToken cancellationToken = default, bool includeContact = false, bool includeCosts = false)
    {
        var idempotencyKey = OrderRules.OptionalIdempotencyKey(request.IdempotencyKey);
        if (request.MoneyAccountId == Guid.Empty)
            throw new RetailException(400, "A money account is required for a pre-delivery refund.");
        var reason = OrderRules.Optional(request.Reason, 500, "Refund reason");
        if (reason is null || reason.Length < 5)
            throw new RetailException(400, "A refund reason of at least 5 characters is required.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");

            if (idempotencyKey is not null)
            {
                var existing = order.PreDeliveryRefunds.SingleOrDefault(r => string.Equals(r.IdempotencyKey, idempotencyKey, StringComparison.Ordinal));
                if (existing is not null)
                {
                    if (existing.MoneyAccountId != request.MoneyAccountId
                        || !string.Equals(existing.Reason, reason, StringComparison.Ordinal))
                    {
                        throw new RetailException(409, "This idempotency key was already used with different refund details.",
                            extensions: new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return OrderMapping.ToView(order, includeContact, includeCosts);
                }
            }

            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            OrderRules.EnsureCanPreDeliveryRefund(order);

            var refundAmount = OrderRules.NetPaid(order);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var refund = new OrderPreDeliveryRefund
            {
                Id = Guid.CreateVersion7(),
                OrderId = order.Id,
                MoneyAccountId = request.MoneyAccountId,
                Amount = refundAmount,
                Reason = reason,
                IdempotencyKey = idempotencyKey,
                ActorUserAccountId = actorId,
                CreatedAtUtc = now
            };
            var entry = new MoneyEntry(MoneySource.PreDeliveryRefund, refund.Id, refundAmount, order.Reference, reason,
                BusinessDay.Of(now, businessZone), actorId, now);
            await MoneyLedger.PostOutAsync(db, request.MoneyAccountId, MoneyAccountKind.Cash, entry, cancellationToken, requireKindMatch: false);

            order.PreDeliveryRefunds.Add(refund);
            order.RefundedAmount = decimal.Round(order.RefundedAmount + refundAmount, 2);
            order.PaymentStatus = PaymentStatus.Refunded;
            order.UpdatedAtUtc = now;
            order.RowVersion++;
            order.Events.Add(OrderMapping.Event("Payment:PreDeliveryRefund", $"{refundAmount:0.##} · {reason}", actorId, now));

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }
}
