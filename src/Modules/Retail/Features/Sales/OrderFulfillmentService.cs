using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Shipping details (courier, waybill), the stock reservation of a confirmed order and what happens when it ends.</summary>
public sealed class OrderFulfillmentService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public async Task<OrderView> SetShippingAsync(Guid id, OrderShippingRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        var courierName = OrderRules.Optional(request.CourierName, 120, "Courier name");
        var waybillNumber = OrderRules.Optional(request.WaybillNumber, 80, "Waybill number");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await LoadAsync(db, id, request.RowVersion, cancellationToken);
            if (order.FulfillmentMethod != OrderFulfillment.Delivery) throw new RetailException(409, "Only a delivery order has shipping details.");
            order.CourierName = courierName;
            order.WaybillNumber = waybillNumber;
            Touch(order, "Shipping", $"{order.CourierName} {order.WaybillNumber}".Trim(), actorId);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Records that the store could not reach the customer (timeline event <c>Contact:Unreachable</c>); the caller then emails the
    /// customer and the admin page opens WhatsApp. Only an order still open can be marked.
    /// </summary>
    public async Task<OrderView> MarkCustomerUnreachableAsync(Guid id, OrderContactRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await LoadAsync(db, id, request.RowVersion, cancellationToken);
            Touch(order, "Contact:Unreachable", null, actorId);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Corrects phone, WhatsApp, optional email, and (for Delivery orders) address details on an open order before shipping
    /// or pickup delivery (P06-DEC-01). Never touches Governorate, fees, UserAccount/Person, reservation, or items; re-checks
    /// blacklist and coupon eligibility atomically under row locks and records non-PII timeline event + full audit diff.
    /// </summary>
    public async Task<OrderView> UpdateCustomerContactAsync(Guid id, OrderCustomerContactUpdateRequest request, Guid actorId,
        CancellationToken cancellationToken = default, bool includeContact = false, bool includeCosts = false)
    {
        var newPhone = OrderRules.Phone(request.Phone);
        var newWhatsApp = OrderRules.WhatsAppNumber(request.PhoneHasWhatsApp, request.WhatsAppNumber);
        var newEmail = OrderRules.Email(request.CustomerEmail);
        var note = OrderRules.Optional(request.Note, 500, "Note");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion)
                throw new RetailException(409, "The order was changed by another user.");
            OrderRules.EnsureCanEditCustomerContact(order);

            string? newArea = order.Area;
            string? newStreet = order.Street;
            string? newBuilding = order.Building;
            string? newLandmark = order.Landmark;

            if (order.FulfillmentMethod == OrderFulfillment.Pickup)
            {
                if (request.Address is { } addr
                    && (!string.IsNullOrWhiteSpace(addr.Area)
                        || !string.IsNullOrWhiteSpace(addr.Street)
                        || !string.IsNullOrWhiteSpace(addr.Building)
                        || !string.IsNullOrWhiteSpace(addr.Landmark)))
                {
                    throw new RetailException(400, "Pickup orders do not have a delivery address.");
                }
            }
            else if (request.Address is { } deliveryAddr)
            {
                newArea = OrderRules.Required(deliveryAddr.Area, 120, "Area");
                newStreet = OrderRules.Required(deliveryAddr.Street, 200, "Street");
                newBuilding = OrderRules.Optional(deliveryAddr.Building, 120, "Building, floor and flat");
                newLandmark = OrderRules.Optional(deliveryAddr.Landmark, 200, "Landmark");
            }

            var newAddressKey = OrderRules.AddressKey(order.Governorate, newArea, newStreet, newBuilding);
            var newBlacklisted = await BlacklistService.AnyMatchAsync(db, newPhone, newEmail, newAddressKey, cancellationToken);
            if (newBlacklisted && order.Status != OrderStatus.New && order.PaymentStatus != PaymentStatus.Paid)
            {
                throw new RetailException(
                    409,
                    "The updated customer contact or address matches the blacklist and cannot be applied to a confirmed unpaid order.",
                    extensions: new Dictionary<string, object?> { ["code"] = "BLACKLIST_CONFLICT" });
            }

            if (order.CouponId is Guid couponId)
            {
                // Lock order -> coupon (never reversed by checkout/POS) so concurrent edits and checkouts serialize cleanly.
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM coupons WHERE id = {couponId} FOR UPDATE",
                    cancellationToken);
                var coupon = await db.Coupons.AsNoTracking()
                    .SingleOrDefaultAsync(c => c.Id == couponId, cancellationToken);
                if (coupon is not null)
                {
                    if (coupon.MaxUses is int maxUses)
                    {
                        var otherUses = await db.Orders.AsNoTracking()
                            .CountAsync(o => o.Id != order.Id && o.CouponId == coupon.Id && o.Status != OrderStatus.Cancelled, cancellationToken);
                        if (otherUses + 1 > maxUses)
                        {
                            throw new RetailException(409, "The order's coupon has reached its maximum allowed uses.",
                                extensions: new Dictionary<string, object?> { ["code"] = "COUPON_CONFLICT" });
                        }
                    }

                    if (coupon.OncePerCustomer)
                    {
                        var otherSameCustomer = order.UserAccountId is Guid accountId
                            ? await db.Orders.AsNoTracking().AnyAsync(
                                o => o.Id != order.Id && o.CouponId == coupon.Id && o.Status != OrderStatus.Cancelled
                                    && (o.PhoneNumber == newPhone || o.UserAccountId == accountId),
                                cancellationToken)
                            : await db.Orders.AsNoTracking().AnyAsync(
                                o => o.Id != order.Id && o.CouponId == coupon.Id && o.Status != OrderStatus.Cancelled
                                    && o.PhoneNumber == newPhone,
                                cancellationToken);
                        if (otherSameCustomer)
                        {
                            throw new RetailException(409, "This customer has already used the order's coupon.",
                                extensions: new Dictionary<string, object?> { ["code"] = "COUPON_ALREADY_USED" });
                        }
                    }
                }
            }

            var changedFields = new List<string>(5);
            if (!string.Equals(order.PhoneNumber, newPhone, StringComparison.Ordinal))
            {
                order.PhoneNumber = newPhone;
                changedFields.Add("phone");
            }
            if (order.PhoneHasWhatsApp != request.PhoneHasWhatsApp
                || !string.Equals(order.WhatsAppNumber, newWhatsApp, StringComparison.Ordinal))
            {
                order.PhoneHasWhatsApp = request.PhoneHasWhatsApp;
                order.WhatsAppNumber = newWhatsApp;
                changedFields.Add("whatsapp");
            }
            if (!string.Equals(order.CustomerEmail, newEmail, StringComparison.Ordinal))
            {
                order.CustomerEmail = newEmail;
                changedFields.Add("email");
            }
            if (!string.Equals(order.Area, newArea, StringComparison.Ordinal)
                || !string.Equals(order.Street, newStreet, StringComparison.Ordinal)
                || !string.Equals(order.Building, newBuilding, StringComparison.Ordinal)
                || !string.Equals(order.Landmark, newLandmark, StringComparison.Ordinal))
            {
                order.Area = newArea;
                order.Street = newStreet;
                order.Building = newBuilding;
                order.Landmark = newLandmark;
                changedFields.Add("address");
            }
            if (order.IsBlacklisted != newBlacklisted)
            {
                order.IsBlacklisted = newBlacklisted;
                changedFields.Add("blacklist");
            }

            if (changedFields.Count == 0)
            {
                await transaction.CommitAsync(cancellationToken);
                return OrderMapping.ToView(order, includeContact, includeCosts);
            }

            // Field names plus a staff note restricted to contact readers. The audit records the full diff.
            var eventSummary = $"Updated: {string.Join(", ", changedFields)}";
            var eventNotes = note is null ? eventSummary : $"{eventSummary} · {note}";
            Touch(order, OrderMapping.ContactUpdated, eventNotes, actorId);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Restarts the hold for <c>Hours</c> from now (when given) and sets what happens when it ends.</summary>
    public async Task<OrderView> SetReservationAsync(Guid id, OrderReservationRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        if (request.Hours is int validatedHours) OrderRules.ValidateReservationHours(validatedHours);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await LoadAsync(db, id, request.RowVersion, cancellationToken);
            if (!OrderRules.HoldsReservation(order.Status)) throw new RetailException(409, "Only a confirmed order that has not shipped holds stock.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (request.Hours is int hours)
            {
                order.ReservedUntilUtc = now.AddHours(hours);
                order.ReservationExpiredAtUtc = null;
            }
            else if (request.AutoRelease && order.ReservationExpiredAtUtc is not null && order.ReservedUntilUtc <= now)
            {
                // Switching an already-expired notify-only order to auto-release re-arms expiry processing.
                order.ReservationExpiredAtUtc = null;
            }
            order.ReservationAutoRelease = request.AutoRelease;
            Touch(order, "Reservation", $"{order.ReservedUntilUtc:u} · {(order.ReservationAutoRelease ? "release" : "notify")}", actorId);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Ends due reservations: an order set to auto-release is cancelled and its stock returns; any other order is only
    /// flagged (<c>ReservationExpiredAtUtc</c>) so the admin sees it. Returns how many orders were handled.
    /// </summary>
    public async Task<int> ProcessExpiredReservationsAsync(CancellationToken cancellationToken = default) =>
        (await ExpireDueReservationsAsync(cancellationToken)).Handled;

    /// <summary>
    /// Ends due reservations and returns both the count actually handled and the orders that were auto-cancelled,
    /// so the background job can email and notify the affected customers.
    /// </summary>
    public async Task<(int Handled, IReadOnlyList<OrderView> AutoCancelled)> ExpireDueReservationsAsync(CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var dueIds = await db.Orders.AsNoTracking()
            .Where(order => order.ReservedUntilUtc != null && order.ReservedUntilUtc <= now && order.ReservationExpiredAtUtc == null &&
                (order.Status == OrderStatus.Confirmed || order.Status == OrderStatus.Preparing))
            .OrderBy(order => order.ReservedUntilUtc).Select(order => order.Id).Take(50).ToListAsync(cancellationToken);
        var handledCount = 0;
        var cancelled = new List<OrderView>();
        foreach (var id in dueIds)
        {
            var (handled, released) = await ExpireAsync(id, now, cancellationToken);
            if (!handled) continue;
            handledCount++;
            if (released is not null) cancelled.Add(released);
        }
        return (handledCount, cancelled);
    }

    private async Task<(bool Handled, OrderView? AutoCancelled)> ExpireAsync(Guid id, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails().SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
            if (order is null
                || !OrderRules.HoldsReservation(order.Status)
                || order.ReservedUntilUtc is null
                || order.ReservedUntilUtc > now
                || order.ReservationExpiredAtUtc is not null)
                return (false, null);
            var autoReleased = false;
            var netPaid = decimal.Round(order.PaidAmount - order.RefundedAmount, 2);
            if (order.ReservationAutoRelease && netPaid <= 0m)
            {
                await OrderStockAllocator.ReleaseAsync(db, order, cancellationToken);
                order.Status = OrderStatus.Cancelled;
                order.ReservedUntilUtc = null;
                order.ReservationExpiredAtUtc = null;
                order.Events.Add(OrderMapping.Event("ReservationExpired:Released", null, null, now));
                autoReleased = true;
            }
            else
            {
                order.ReservationExpiredAtUtc = now;
                var note = order.ReservationAutoRelease && netPaid > 0m
                    ? $"Paid amount ({netPaid:0.##}) must be refunded before cancelling"
                    : null;
                order.Events.Add(OrderMapping.Event("ReservationExpired", note, null, now));
            }
            order.UpdatedAtUtc = now; order.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (true, autoReleased ? OrderMapping.ToView(order, includeContact: true, includeCosts: false) : null);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static async Task<StoreOrder> LoadAsync(RetailDbContext db, Guid id, long rowVersion, CancellationToken cancellationToken)
    {
        var order = await db.Orders.WithDetails().SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Order was not found.");
        if (order.RowVersion != rowVersion) throw new RetailException(409, "The order was changed by another user.");
        if (order.Status is OrderStatus.Cancelled or OrderStatus.Completed) throw new RetailException(409, "The order is closed.");
        return order;
    }

    private void Touch(StoreOrder order, string eventType, string? notes, Guid actorId)
    {
        order.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        order.RowVersion++;
        order.Events.Add(OrderMapping.Event(eventType, notes, actorId, order.UpdatedAtUtc));
    }
}
