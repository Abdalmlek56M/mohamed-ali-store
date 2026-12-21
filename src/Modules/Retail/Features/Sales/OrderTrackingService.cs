using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Public tracking link (/t/{token}, no login) and the customer's satisfaction score after delivery.</summary>
public sealed class OrderTrackingService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private const int MaxTokenLength = 32;

    public async Task<TrackingView> GetAsync(string token, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return ToView(await FindAsync(db, token, tracked: false, cancellationToken), timeProvider.GetUtcNow());
    }

    /// <summary>One rating (1–5) per order, once it is delivered. Locked inside a transaction so concurrent submits cannot race.</summary>
    public async Task<TrackingView> RateAsync(string token, OrderRatingRequest request, CancellationToken cancellationToken = default)
    {
        OrderRules.ValidateRating(request.Score);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var existing = await FindAsync(db, token, tracked: false, cancellationToken);
            await db.LockOrderAsync(existing.Id, cancellationToken);
            var order = await FindAsync(db, token, tracked: true, cancellationToken);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (!CanRate(order)) throw new RetailException(409, "The order can be rated once, after it is delivered.");
            var timeline = OrderMapping.CustomerTimeline(order);
            var deliveredAt = OrderMapping.CustomerStatus(order) == OrderStatus.Delivered
                ? timeline.LastOrDefault(step => step.Status == OrderStatus.Delivered)?.At
                : null;
            if (TrackingRules.DetailsExpired(deliveredAt, now, TrackingRules.DetailsVisibleDays))
                throw new RetailException(409, "The rating window for this order has expired.");
            order.SatisfactionScore = request.Score;
            order.SatisfactionComment = OrderRules.Optional(request.Comment, 500, "Comment");
            order.RatedAtUtc = now;
            order.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToView(order, now);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<Guid> FindOrderIdByTokenAsync(string token, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var order = await FindAsync(db, token, tracked: false, cancellationToken);
        EnsureCanUploadTransferReceipt(order);
        return order.Id;
    }

    private static void EnsureCanUploadTransferReceipt(StoreOrder order)
    {
        if (order.Status is OrderStatus.Cancelled or OrderStatus.Completed)
            throw new RetailException(409, "Transfer receipts can no longer be uploaded for this order.");
        if (string.Equals(order.TransferReceiptStatus, "Approved", StringComparison.OrdinalIgnoreCase))
            throw new RetailException(409, "The transfer receipt for this order has already been approved.");
        if (order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Waived or PaymentStatus.Refunded)
            throw new RetailException(409, "Payment for this order is already settled.");
    }

    public async Task<(string? PreviousStorageKey, TrackingView Tracking)> SetTransferReceiptAsync(string token, string storageKey, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var existing = await FindAsync(db, token, tracked: false, cancellationToken);
            await db.LockOrderAsync(existing.Id, cancellationToken);
            var order = await FindAsync(db, token, tracked: true, cancellationToken);
            EnsureCanUploadTransferReceipt(order);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var previous = order.TransferReceiptStorageKey;
            order.TransferReceiptStorageKey = storageKey;
            order.TransferReceiptStatus = "Pending";
            order.TransferReceiptUploadedAtUtc = now;
            order.TransferReceiptReviewNote = null;
            order.TransferReceiptReviewedAtUtc = null;
            order.TransferReceiptReviewedByUserAccountId = null;
            order.UpdatedAtUtc = now;
            order.RowVersion++;
            order.Events.Add(OrderMapping.Event("TransferReceipt:Uploaded", null, null, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (previous, ToView(order, now));
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<string> GetTransferReceiptKeyAsync(Guid orderId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var key = await db.Orders.AsNoTracking().Where(order => order.Id == orderId)
            .Select(order => order.TransferReceiptStorageKey).SingleOrDefaultAsync(cancellationToken);
        return string.IsNullOrWhiteSpace(key) ? throw new RetailException(404, "No transfer receipt has been uploaded for this order.") : key;
    }

    public async Task<OrderView> ReviewTransferReceiptAsync(Guid orderId, ReviewTransferReceiptRequest request, Guid actorId,
        bool includeContact, bool includeCosts, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(orderId, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(o => o.Id == orderId, cancellationToken) ?? throw NotFound();
            if (order.RowVersion != request.RowVersion)
                throw new RetailException(409, "The order was updated by someone else. Refresh and try again.");
            if (order.Status is OrderStatus.Cancelled or OrderStatus.Completed)
                throw new RetailException(409, "A closed order cannot change payment.");
            if (string.IsNullOrWhiteSpace(order.TransferReceiptStorageKey))
                throw new RetailException(409, "No transfer receipt has been uploaded for this order.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var status = request.Approved ? "Approved" : "Rejected";
            var note = OrderRules.Optional(request.Note, 300, "Note");
            order.TransferReceiptStatus = status;
            order.TransferReceiptReviewNote = note;
            order.TransferReceiptReviewedAtUtc = now;
            order.TransferReceiptReviewedByUserAccountId = actorId;
            order.UpdatedAtUtc = now;
            order.RowVersion++;
            order.Events.Add(OrderMapping.Event($"TransferReceipt:{status}", note, actorId, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static async Task<StoreOrder> FindAsync(RetailDbContext db, string token, bool tracked, CancellationToken cancellationToken)
    {
        var value = token?.Trim();
        if (string.IsNullOrEmpty(value) || value.Length > MaxTokenLength) throw NotFound();
        var query = tracked ? db.Orders : db.Orders.AsNoTracking();
        return await query.Include(order => order.Items).Include(order => order.Events).AsSplitQuery()
            .SingleOrDefaultAsync(order => order.TrackingToken == value, cancellationToken) ?? throw NotFound();
    }

    private static bool CanRate(StoreOrder order) =>
        order.SatisfactionScore is null && order.Status is OrderStatus.Delivered or OrderStatus.Completed;

    private static TrackingView ToView(StoreOrder order, DateTimeOffset now)
    {
        var timeline = OrderMapping.CustomerTimeline(order);
        var status = OrderMapping.CustomerStatus(order);
        var deliveredAt = status == OrderStatus.Delivered ? timeline.LastOrDefault(step => step.Status == OrderStatus.Delivered)?.At : null;
        if (TrackingRules.DetailsExpired(deliveredAt, now, TrackingRules.DetailsVisibleDays))
            return new TrackingView(order.Reference, status, order.FulfillmentMethod, timeline, null, null, null, [], 0m, 0m, 0m, null, false,
                order.SatisfactionScore, null, true);
        return new TrackingView(order.Reference, status, order.FulfillmentMethod, timeline, order.CourierName, order.WaybillNumber, order.Area,
            order.Items.Select(item => new TrackingItem(item.Name, item.Code, item.Quantity)).ToList(), order.Total, OrderRules.Remaining(order),
            OrderRules.UpfrontDue(order), order.DeliveryTime, CanRate(order), order.SatisfactionScore, TrackingRules.MaskPhone(order.PhoneNumber), false,
            !string.IsNullOrWhiteSpace(order.TransferReceiptStorageKey), order.TransferReceiptStatus, order.TransferReceiptUploadedAtUtc, order.TransferReceiptReviewNote);
    }

    private static RetailException NotFound() => new(404, "The order was not found.");
}
