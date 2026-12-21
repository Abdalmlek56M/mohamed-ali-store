using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Order status workflow. Confirm claims stock and starts the reservation, cancel releases it, complete posts partner earnings.
/// </summary>
public sealed class OrderStatusService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public async Task<OrderView> UpdateStatusAsync(Guid id, OrderStatusRequest request, Guid actorId, ReservationPolicy reservation, InvoicePolicy invoice,
        CancellationToken cancellationToken = default, bool includeContact = false, bool includeCosts = false,
        bool requireSerialOrReasonOnDelivery = false, OfferBelowCostScopeLookup? lookupOfferScopes = null)
    {
        var next = request.Status?.Trim();
        if (next is not (OrderStatus.Confirmed or OrderStatus.Preparing or OrderStatus.Shipped or OrderStatus.Delivered or OrderStatus.Cancelled))
            throw new RetailException(400, next == OrderStatus.Completed
                ? "Completion requires the dedicated completion action and permission."
                : "Unsupported order status.");
        if (request.MissingSerialReasons is { Count: > 0 } && next != OrderStatus.Delivered)
            throw new RetailException(400, "Missing-serial reasons can only be recorded when delivering an order.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            if (order.Status == next) return OrderMapping.ToView(order, includeContact, includeCosts);
            if (order.Status is OrderStatus.Cancelled or OrderStatus.Completed) throw new RetailException(409, "A closed order cannot change status.");
            if (!OrderRules.CanMove(order, next)) throw new RetailException(409, $"The order cannot move from {order.Status} to {next}.");
            OrderRules.EnsureStatusMoveAllowedForPayment(order, next);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (next == OrderStatus.Confirmed)
            {
                // Entries can be removed or restored while an unpaid order is waiting.
                order.IsBlacklisted = await BlacklistService.MatchesAsync(db, order, cancellationToken);
                OrderRules.EnsureCanConfirm(order);
                await OrderStockAllocator.ClaimAsync(db, order, cancellationToken);
                await VerifyConfirmationCostFloorAsync(db, order, lookupOfferScopes, cancellationToken);
                OrderRules.ValidateReservationHours(reservation.Hours);
                order.ReservedUntilUtc = now.AddHours(reservation.Hours);
                order.ReservationAutoRelease = reservation.AutoRelease;
            }
            if (next == OrderStatus.Preparing) OrderRules.EnsureUpfrontPaid(order);
            if (next == OrderStatus.Delivered)
            {
                await SnapshotSerialsAndExceptionsAsync(db, order, request.MissingSerialReasons, actorId, now,
                    requireSerialOrReasonOnDelivery, cancellationToken);
                await SnapshotPartIdentityAsync(db, order, invoice.CategoryNames, now, cancellationToken);
                await WarrantyRegistry.IssueForOrderAsync(db, order, now, cancellationToken);
                await InvoiceRegistry.IssueForOrderAsync(db, order, invoice, now, cancellationToken);
            }
            if (next == OrderStatus.Cancelled)
            {
                OrderRules.EnsureCanCancel(order);
                var hasActiveReturn = await db.OrderReturns.AsNoTracking()
                    .AnyAsync(entry => entry.OrderId == order.Id && entry.Status != ReturnStatus.Rejected, cancellationToken);
                if (hasActiveReturn)
                    throw new RetailException(409, "An order with a return record cannot be cancelled.");
            }
            if (next == OrderStatus.Cancelled && order.Status == OrderStatus.Delivered)
                await WarrantyRegistry.VoidForOrderAsync(db, order.Id, "Order cancelled", actorId, now, cancellationToken);
            if (next == OrderStatus.Cancelled && order.Status == OrderStatus.Shipped)
                await OrderStockAllocator.HoldShippedUnitsForReturnAsync(db, order, actorId, now, OrderRules.Optional(request.Notes, 500, "Notes"), cancellationToken);
            else if (next == OrderStatus.Cancelled && order.Status != OrderStatus.New)
                await OrderStockAllocator.ReleaseAsync(db, order, cancellationToken);
            order.Status = next;
            if (!OrderRules.HoldsReservation(next))
            {
                order.ReservedUntilUtc = null;
                order.ReservationExpiredAtUtc = null;
            }
            order.UpdatedAtUtc = now; order.RowVersion++;
            order.Events.Add(OrderMapping.Event($"Status:{next}", OrderRules.Optional(request.Notes, 2000, "Notes"), actorId, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Post-claim transactional guard for deferred confirmation (P05-QA-02, P05-REV-OBS-01):
    /// Verifies that every actually claimed FIFO unit is either at/above its live acquisition cost,
    /// or covered by a valid owner below-cost approval on the item's frozen offer (same approved unit, unchanged/non-increased cost,
    /// published offer, valid window when priced, and net price at or above the approved offer price).
    /// Rejects with 409 ORDER_CONFIRMATION_COST_CONFLICT without revealing costs or leaving partial reservations.
    /// </summary>
    private static async Task VerifyConfirmationCostFloorAsync(
        RetailDbContext db,
        StoreOrder order,
        OfferBelowCostScopeLookup? lookupOfferScopes,
        CancellationToken cancellationToken)
    {
        var itemsBelowCost = new List<OrderItem>();
        foreach (var item in order.Items)
        {
            if (item.Components.Count == 0) continue;
            var isAssembly = item.AssemblyId is not null && item.UnitId is null;
            if (isAssembly)
            {
                var netLine = decimal.Round(item.LineTotal - item.DiscountAmount, 2);
                var totalCost = decimal.Round(item.Components.Sum(c => c.CostAmount), 2);
                var allAbove = netLine >= totalCost
                    && item.Components.All(c => decimal.Round(c.RevenueAmount - c.DiscountAmount, 2) >= c.CostAmount);
                if (!allAbove)
                    itemsBelowCost.Add(item);
            }
            else
            {
                var allAbove = item.Components.All(c => decimal.Round(c.RevenueAmount - c.DiscountAmount, 2) >= c.CostAmount);
                if (!allAbove)
                    itemsBelowCost.Add(item);
            }
        }

        if (itemsBelowCost.Count == 0)
            return;

        var offerIds = itemsBelowCost
            .Where(i => i.OfferId is Guid oid && oid != Guid.Empty)
            .Select(i => i.OfferId!.Value)
            .Distinct()
            .ToArray();

        IReadOnlyDictionary<Guid, OrderConfirmationOfferScope> offerScopes =
            offerIds.Length > 0 && lookupOfferScopes is not null
                ? await lookupOfferScopes(offerIds, cancellationToken)
                : new Dictionary<Guid, OrderConfirmationOfferScope>();

        var stockItemIds = itemsBelowCost
            .Where(i => i.StockItemId is not null)
            .Select(i => i.StockItemId!.Value)
            .Distinct()
            .ToArray();
        var stockProductIds = stockItemIds.Length == 0
            ? new Dictionary<Guid, Guid?>()
            : await db.StockItems.AsNoTracking()
                .Where(s => stockItemIds.Contains(s.Id))
                .ToDictionaryAsync(s => s.Id, s => s.ProductId, cancellationToken);

        var conflictingItemIds = new List<Guid>();
        foreach (var item in itemsBelowCost)
        {
            if (!IsBelowCostConfirmationValid(item, offerScopes, stockProductIds))
                conflictingItemIds.Add(item.Id);
        }

        if (conflictingItemIds.Count > 0)
        {
            var message = order.Channel == OrderChannel.Store
                ? "This sale draft cannot be confirmed at its saved price. Settle any collected payments before cancelling it, then create a new sale at the correct price."
                : "Cannot confirm this order because the available units no longer qualify for the order's priced offer or minimum price.";
            throw new RetailException(
                409,
                message,
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = "ORDER_CONFIRMATION_COST_CONFLICT",
                    ["orderId"] = order.Id,
                    ["orderItemIds"] = conflictingItemIds.OrderBy(x => x).ToArray()
                });
        }
    }

    private static bool IsBelowCostConfirmationValid(
        OrderItem item,
        IReadOnlyDictionary<Guid, OrderConfirmationOfferScope> offerScopes,
        IReadOnlyDictionary<Guid, Guid?> stockProductIds)
    {
        if (item.OfferId is not Guid offerId
            || item.OfferUnitPrice is not decimal offerUnitPrice
            || item.OfferAppliedAtUtc is not DateTimeOffset appliedAt)
        {
            return false;
        }

        if (!offerScopes.TryGetValue(offerId, out var scope))
            return false;

        if (!scope.BelowCostApproved
            || !string.Equals(scope.Status, "Published", StringComparison.Ordinal)
            || scope.EndsAtUtc is null
            || scope.BelowCostScopeEndsAtUtc != scope.EndsAtUtc
            || appliedAt < scope.StartsAtUtc
            || appliedAt >= scope.BelowCostScopeEndsAtUtc.Value)
        {
            return false;
        }

        var isAssembly = item.AssemblyId is not null && item.UnitId is null;
        OrderConfirmationOfferItemScope? matchedScopeItem = null;
        if (isAssembly && item.AssemblyId is Guid asmId)
        {
            matchedScopeItem = scope.Items.FirstOrDefault(s =>
                string.Equals(s.ItemKind, "Assembly", StringComparison.Ordinal) && s.TargetId == asmId);
        }
        else if (item.StockItemId is Guid stockId)
        {
            var productId = stockProductIds.GetValueOrDefault(stockId);
            matchedScopeItem = scope.Items.FirstOrDefault(s =>
                (string.Equals(s.ItemKind, "StockItem", StringComparison.Ordinal) && s.TargetId == stockId)
                || (productId is Guid pid && string.Equals(s.ItemKind, "Product", StringComparison.Ordinal) && s.TargetId == pid));
        }

        if (matchedScopeItem is null
            || !matchedScopeItem.AllowBelowCost
            || matchedScopeItem.ApprovedMinOfferPrice != offerUnitPrice
            || matchedScopeItem.ApprovedUnitMaxCosts.Count == 0)
        {
            return false;
        }

        if (isAssembly)
        {
            var netLine = decimal.Round(item.LineTotal - item.DiscountAmount, 2);
            if (netLine < offerUnitPrice)
                return false;
            return item.Components.All(c =>
                matchedScopeItem.ApprovedUnitMaxCosts.TryGetValue(c.UnitId, out var approvedMaxCost)
                && c.CostAmount <= approvedMaxCost);
        }

        foreach (var component in item.Components)
        {
            var net = decimal.Round(component.RevenueAmount - component.DiscountAmount, 2);
            if (net >= component.CostAmount)
                continue;
            if (net < offerUnitPrice)
                return false;
            if (!matchedScopeItem.ApprovedUnitMaxCosts.TryGetValue(component.UnitId, out var approvedMaxCost)
                || component.CostAmount > approvedMaxCost)
            {
                return false;
            }
        }
        return true;
    }

    /// <summary>
    /// Freezes each unit's serial number at invoice issuance (delivery) so reprints stay faithful after returns or resale,
    /// enforces the optional store requirement for a serial or documented reason per actual allocated unit,
    /// and stores any structured per-unit no-serial exception reasons with actor and timestamp (never fabricated, never shown to customers).
    /// </summary>
    private static async Task SnapshotSerialsAndExceptionsAsync(RetailDbContext db, StoreOrder order,
        IReadOnlyList<MissingSerialExceptionInput>? reasons, Guid actorId, DateTimeOffset now,
        bool requireSerialOrReasonOnDelivery, CancellationToken cancellationToken)
    {
        var components = order.Items.SelectMany(item => item.Components).ToList();
        var byUnit = components.GroupBy(component => component.UnitId).ToDictionary(group => group.Key, group => group.First());
        var orderedUnitIds = byUnit.Keys.OrderBy(unitId => unitId).ToArray();
        // Lock the order's actual units in deterministic order before reading serials so concurrent pre-delivery serial edits
        // (which also lock inventory_units FOR UPDATE) serialize cleanly with delivery, invoice snapshot, and warranty issuance.
        if (orderedUnitIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM inventory_units WHERE id = ANY({orderedUnitIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        var serialsByUnit = orderedUnitIds.Length == 0
            ? new Dictionary<Guid, string?>()
            : await db.Units.AsNoTracking()
                .Where(unit => orderedUnitIds.Contains(unit.Id))
                .ToDictionaryAsync(unit => unit.Id, unit => string.IsNullOrWhiteSpace(unit.SerialNumber) ? null : unit.SerialNumber.Trim(), cancellationToken);

        var cleanedReasons = new Dictionary<Guid, string>();
        if (reasons is { Count: > 0 })
        {
            foreach (var entry in reasons)
            {
                if (entry is null)
                    throw new RetailException(400, "A missing-serial reason is required and must be at most 500 characters.");
                if (!byUnit.ContainsKey(entry.UnitId))
                    throw new RetailException(400, "A missing-serial reason refers to a unit outside this order.");
                if (cleanedReasons.ContainsKey(entry.UnitId))
                    throw new RetailException(400, "Duplicate missing-serial reason for the same unit.");
                var text = entry.Reason?.Trim();
                if (string.IsNullOrWhiteSpace(text) || text.Length > 500)
                    throw new RetailException(400, "A missing-serial reason is required and must be at most 500 characters.");
                if (text.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')))
                    throw new RetailException(400, "A missing-serial reason contains invalid control characters.");
                if (serialsByUnit.TryGetValue(entry.UnitId, out var existingSerial) && existingSerial is not null)
                    throw new RetailException(409, "A missing-serial reason cannot be recorded for a unit that already has a serial number.");
                cleanedReasons[entry.UnitId] = text;
            }
        }

        if (requireSerialOrReasonOnDelivery)
        {
            var undocumented = components
                .Where(component =>
                {
                    var effectiveSerial = component.SerialSnapshotCapturedAtUtc is not null
                        ? component.SerialNumberSnapshot
                        : serialsByUnit.GetValueOrDefault(component.UnitId);
                    return string.IsNullOrWhiteSpace(effectiveSerial)
                        && !cleanedReasons.ContainsKey(component.UnitId)
                        && string.IsNullOrWhiteSpace(component.MissingSerialReason);
                })
                .Select(component => component.UnitId)
                .Distinct()
                .OrderBy(unitId => unitId)
                .ToArray();
            if (undocumented.Length > 0)
            {
                throw new RetailException(
                    409,
                    "Each unit without a serial number requires a clear reason before delivery.",
                    extensions: new Dictionary<string, object?>
                    {
                        ["code"] = "SERIAL_REASON_REQUIRED",
                        ["missingUnitIds"] = undocumented
                    });
            }
        }

        foreach (var component in components)
        {
            var serial = serialsByUnit.GetValueOrDefault(component.UnitId);
            if (component.SerialSnapshotCapturedAtUtc is null)
            {
                component.SerialNumberSnapshot = serial;
                component.SerialSnapshotCapturedAtUtc = now;
            }
            if (serial is null && cleanedReasons.TryGetValue(component.UnitId, out var reason))
            {
                component.MissingSerialReason = reason;
                component.MissingSerialRecordedByUserAccountId = actorId;
                component.MissingSerialRecordedAtUtc = now;
            }
        }
    }

    /// <summary>
    /// Freezes what each sold unit is printed as on the invoice (code, name, condition and catalog category) at delivery (P08-DEC-02),
    /// so later edits to the stock item or category never rewrite an issued invoice. Legacy rows stay null and are not fabricated.
    /// </summary>
    private static async Task SnapshotPartIdentityAsync(RetailDbContext db, StoreOrder order, IReadOnlyDictionary<Guid, string>? categoryNames,
        DateTimeOffset now, CancellationToken cancellationToken)
    {
        var components = order.Items.SelectMany(item => item.Components).Where(component => component.PartSnapshotCapturedAtUtc is null).ToList();
        if (components.Count == 0) return;
        var unitIds = components.Select(component => component.UnitId).Distinct().ToArray();
        var units = await db.Units.AsNoTracking().Include(unit => unit.StockItem)
            .Where(unit => unitIds.Contains(unit.Id)).ToDictionaryAsync(unit => unit.Id, cancellationToken);
        foreach (var component in components)
        {
            var unit = units[component.UnitId];
            var categoryId = unit.StockItem.CategoryId;
            var categoryName = categoryId is Guid id && categoryNames is not null && categoryNames.TryGetValue(id, out var name) ? name : null;
            component.PartSnapshot = InvoiceSnapshots.SerializePart(new InvoicePartSnapshot(unit.StockItem.Code, unit.Name, unit.Condition,
                categoryId, categoryName, unit.ProductId));
            component.PartSnapshotCapturedAtUtc = now;
        }
    }

    public async Task<OrderView> CompleteOrderAsync(Guid id, CompleteOrderRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false)
    {
        var notes = OrderRules.Optional(request.Notes, 2000, "Notes");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken) ?? throw new RetailException(404, "Order was not found.");
            if (order.RowVersion != request.RowVersion) throw new RetailException(409, "The order was changed by another user.");
            if (order.Status == OrderStatus.Completed) return OrderMapping.ToView(order, includeContact, includeCosts);
            if (order.Status != OrderStatus.Delivered)
                throw new RetailException(409, "Only a delivered order can be completed.");
            if (order.PaymentRequired && order.PaymentStatus != PaymentStatus.Paid)
                throw new RetailException(409, "Payment must be confirmed before completion.");
            // Pickup: the customer pays at the store (cash recorded → Paid), or the owner waives it explicitly (owner decision 18 Nov 2026).
            if (!order.PaymentRequired && order.PaymentStatus is not (PaymentStatus.Paid or PaymentStatus.Waived))
                throw new RetailException(409, "Record the payment or an explicit waiver before completion.");

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            await PartnerEarningsPosting.PostForOrderAsync(db, order, timeProvider, cancellationToken);
            await CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync(db, order, actorId, now, cancellationToken);
            order.Status = OrderStatus.Completed;
            order.UpdatedAtUtc = now; order.RowVersion++;
            order.Events.Add(OrderMapping.Event("Status:Completed", notes, actorId, order.UpdatedAtUtc));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }
}
