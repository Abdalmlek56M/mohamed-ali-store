using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Website checkout (guest or signed in) and order reads for admin and customers.
/// </summary>
public sealed class OrderService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    /// <summary>How many orders are still <c>New</c> and arrived after <paramref name="since"/> (all of them when none): the sidebar badge.</summary>
    public async Task<int> CountNewSinceAsync(DateTimeOffset? since, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Orders.AsNoTracking()
            .CountAsync(order => order.Status == OrderStatus.New && (since == null || order.CreatedAtUtc > since), cancellationToken);
    }

    /// <summary>
    /// Creates a <c>New</c> order from the cart: lines are re-priced from published items/builds, the fee and upfront part
    /// come from the store settings (<paramref name="policy"/>), a coupon code takes its discount off the lines (the minimum order is
    /// checked before it), and a blacklisted customer's order is flagged.
    /// When <see cref="CheckoutRequest.IdempotencyKey"/> is provided, concurrent and sequential retries with the same payload
    /// return the existing order without duplicating orders, coupon uses, or notifications, and mismatched payloads fail with 409.
    /// </summary>
    public async Task<PlacedOrder> CreateOnlineAsync(CheckoutRequest request, CheckoutPolicy policy, CancellationToken cancellationToken = default)
    {
        var idempotencyKey = OrderRules.OptionalIdempotencyKey(request.IdempotencyKey);
        if (request.TermsAccepted != true) throw new RetailException(400, "Terms and Privacy consent is required.");
        if (request.ExpectedSubtotal is decimal expectedCheck && (expectedCheck < 0m || decimal.Round(expectedCheck, 2) != expectedCheck))
            throw new RetailException(400, "The expected subtotal must be zero or more.");
        if (request.ExpectedCouponDiscount is decimal expectedCouponCheck && (expectedCouponCheck < 0m || decimal.Round(expectedCouponCheck, 2) != expectedCouponCheck))
            throw new RetailException(400, "The expected coupon discount must be zero or more.");
        var fulfillment = OrderRules.Fulfillment(request.FulfillmentMethod);
        var address = OrderRules.Address(request.Address, fulfillment);
        var method = OrderRules.PaymentMethod(request.PaymentMethod, OrderChannel.Online);
        if (!policy.PaymentMethods.Contains(method)) throw new RetailException(400, "This payment method is not available.");
        var (usage, usageNote) = OrderUsage.Parse(request.Usage, request.UsageNote);
        var leadSource = OrderRules.Optional(request.LeadSource, 60, "Lead source");
        var notes = OrderRules.Optional(request.Notes, 2000, "Notes");
        var requestHash = idempotencyKey is null
            ? null
            : ComputeCheckoutRequestHash(request, policy.UserAccountId, fulfillment, address, method, usage, usageNote, leadSource, notes);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (idempotencyKey is not null)
            {
                await OrderDrafting.LockCreationKeyAsync(db, idempotencyKey, cancellationToken);
                var existing = await db.Orders.AsNoTracking().WithDetails()
                    .SingleOrDefaultAsync(order => order.CheckoutIdempotencyKey == idempotencyKey, cancellationToken);
                if (existing is not null)
                {
                    if (existing.Channel != OrderChannel.Online || existing.UserAccountId != policy.UserAccountId
                        || !string.Equals(existing.CheckoutRequestHash, requestHash, StringComparison.Ordinal))
                    {
                        throw new RetailException(409, "This idempotency key was already used for a different order.",
                            extensions: new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return new PlacedOrder(
                        OrderMapping.ToView(existing, includeContact: true, includeCosts: false),
                        OrderMapping.ToCustomerView(existing),
                        WasReplayed: true);
                }
            }

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var priced = await OrderDrafting.PriceLinesWithUnitsAsync(db, request.Items, OrderChannel.Online, policy.BuildPrice, cancellationToken,
                now, policy.PriceOptions, policy.OfferPriceForStockItem, policy.OfferPriceForAssembly,
                policy.OfferForStockItem, policy.OfferForAssembly);
            var items = priced.Items;
            var itemsTotal = items.Sum(item => item.LineTotal - item.DiscountAmount);
            if (itemsTotal < policy.MinimumOrder) throw new RetailException(400, $"The minimum order is {policy.MinimumOrder:0.##} EGP.");
            var coupon = await CouponRedemption.RedeemAsync(db, request.CouponCode, request.Customer?.Phone, policy.UserAccountId,
                items, priced.Units, priced.AppliedOffers, now, cancellationToken);
            var shipping = policy.ShippingFor(items.Sum(item => item.LineTotal - item.DiscountAmount));
            var order = OrderDrafting.NewOrder(request.Customer, fulfillment, address, OrderChannel.Online, items, shipping, now);
            CouponRedemption.Stamp(order, coupon);
            var subtotalChanged = request.ExpectedSubtotal is decimal expectedSubtotal && order.Subtotal != expectedSubtotal;
            var couponChanged = request.ExpectedCouponDiscount is decimal expectedCouponDiscount && order.CouponDiscount != expectedCouponDiscount;
            if (subtotalChanged || couponChanged)
            {
                var extensions = new Dictionary<string, object?>
                {
                    ["code"] = "PRICE_CHANGED",
                    ["expectedSubtotal"] = request.ExpectedSubtotal ?? order.Subtotal,
                    ["actualSubtotal"] = order.Subtotal
                };
                if (request.ExpectedCouponDiscount is decimal expCoupon)
                {
                    extensions["expectedCouponDiscount"] = expCoupon;
                    extensions["actualCouponDiscount"] = order.CouponDiscount;
                }
                throw new RetailException(409, "Order prices have changed since your last review. Please review the updated total and confirm again.",
                    extensions: extensions);
            }
            order.CheckoutIdempotencyKey = idempotencyKey;
            order.CheckoutRequestHash = requestHash;
            order.UserAccountId = policy.UserAccountId;
            order.PaymentMethod = method;
            order.PaymentRequired = fulfillment == OrderFulfillment.Delivery;
            order.UpfrontAmount = fulfillment == OrderFulfillment.Delivery ? policy.UpfrontFor(order.Subtotal, shipping.Fee) : 0m;
            order.DepositAmount = fulfillment == OrderFulfillment.Delivery ? Math.Min(policy.DepositFor?.Invoke(order.Subtotal) ?? 0m, order.UpfrontAmount) : 0m;
            order.LeadSource = leadSource;
            order.Usage = usage;
            order.UsageNote = usageNote;
            order.Notes = notes;
            order.TermsAcceptedAtUtc = now;
            order.TermsPolicyVersion = policy.TermsPolicyVersion;
            order.IsBlacklisted = await BlacklistService.MatchesAsync(db, order, cancellationToken);
            order.Events.Add(OrderMapping.Event("OrderCreated", OrderChannel.Online, policy.UserAccountId, now));
            db.Orders.Add(order);
            for (var attempt = 0; ; attempt++)
            {
                const string savepoint = "insert_online_order";
                await transaction.CreateSavepointAsync(savepoint, cancellationToken);
                try
                {
                    await db.SaveChangesAsync(cancellationToken);
                    break;
                }
                catch (DbUpdateException ex) when (attempt < 4
                    && ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ux_store_orders_reference" })
                {
                    await transaction.RollbackToSavepointAsync(savepoint, cancellationToken);
                    order.Reference = OrderDrafting.NewReference(now);
                }
            }
            await transaction.CommitAsync(cancellationToken);
            return new PlacedOrder(OrderMapping.ToView(order, includeContact: true, includeCosts: false), OrderMapping.ToCustomerView(order), WasReplayed: false);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static string ComputeCheckoutRequestHash(CheckoutRequest request, Guid? userAccountId, string fulfillment,
        OrderAddress? address, string method, string? usage, string? usageNote, string? leadSource, string? notes)
    {
        var customerName = OrderRules.Required(request.Customer?.Name, 200, "Customer name");
        var phone = OrderRules.Phone(request.Customer?.Phone);
        var phoneHasWhatsApp = request.Customer?.PhoneHasWhatsApp == true;
        var whatsAppNumber = OrderRules.WhatsAppNumber(request.Customer) ?? string.Empty;
        var email = OrderRules.Email(request.Customer?.Email) ?? string.Empty;
        if (request.Items is null || request.Items.Count is < 1 or > OrderRules.MaxLines)
            throw new RetailException(400, $"An order needs between 1 and {OrderRules.MaxLines} lines.");

        var sb = new StringBuilder(512);
        sb.Append(userAccountId?.ToString("N") ?? "guest").Append('\n');
        sb.Append(customerName).Append('|').Append(phone).Append('|').Append(phoneHasWhatsApp ? '1' : '0')
            .Append('|').Append(whatsAppNumber).Append('|').Append(email).Append('\n');
        sb.Append(fulfillment).Append('|')
            .Append(address?.Governorate ?? string.Empty).Append('|')
            .Append(address?.Area ?? string.Empty).Append('|')
            .Append(address?.Street ?? string.Empty).Append('|')
            .Append(address?.Building ?? string.Empty).Append('|')
            .Append(address?.Landmark ?? string.Empty).Append('\n');
        sb.Append(method).Append('|').Append(leadSource ?? string.Empty).Append('|')
            .Append(usage ?? string.Empty).Append('|').Append(usageNote ?? string.Empty).Append('|')
            .Append(notes ?? string.Empty).Append('\n');
        sb.Append(string.IsNullOrWhiteSpace(request.CouponCode) ? string.Empty : request.CouponCode.Trim().ToUpperInvariant()).Append('|')
            .Append(request.ExpectedSubtotal?.ToString("0.00", CultureInfo.InvariantCulture) ?? string.Empty).Append('|')
            .Append(request.ExpectedCouponDiscount?.ToString("0.00", CultureInfo.InvariantCulture) ?? string.Empty).Append('\n');
        foreach (var item in request.Items)
        {
            sb.Append(item.StockItemId?.ToString("N") ?? string.Empty).Append('|')
                .Append(item.AssemblyId?.ToString("N") ?? string.Empty).Append('|')
                .Append(item.Code?.Trim().ToUpperInvariant() ?? string.Empty).Append('|')
                .Append(item.Quantity.ToString(CultureInfo.InvariantCulture)).Append('|')
                .Append(item.PriceOption?.Trim() ?? string.Empty).Append('\n');
        }
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(sb.ToString())));
    }

    public async Task<IReadOnlyList<OrderView>> ListOrdersAsync(string? status, bool includeContact = true, bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.Orders.AsNoTracking().WithDetails().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) { var value = status.Trim(); query = query.Where(order => order.Status == value); }
        var rows = await query.OrderByDescending(order => order.CreatedAtUtc).Take(300).ToListAsync(cancellationToken);
        await BlacklistService.RefreshPendingAsync(db, rows, cancellationToken);
        return rows.Select(order => OrderMapping.ToView(order, includeContact, includeCosts)).ToList();
    }

    public async Task<IReadOnlyList<CustomerOrderView>> ListMyOrdersAsync(Guid userAccountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Orders.AsNoTracking().WithDetails()
            .Where(order => order.UserAccountId == userAccountId).OrderByDescending(order => order.CreatedAtUtc).ToListAsync(cancellationToken);
        return rows.Select(OrderMapping.ToCustomerView).ToList();
    }

    /// <summary>The coupons the account used, newest first (a cancelled order keeps its entry, marked by its status).</summary>
    public async Task<IReadOnlyList<CouponUseView>> ListMyCouponUsesAsync(Guid userAccountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Orders.AsNoTracking()
            .Where(order => order.UserAccountId == userAccountId && order.CouponCode != null).OrderByDescending(order => order.CreatedAtUtc)
            .Select(order => new { order.Id, order.Reference, order.CreatedAtUtc, order.Status, order.CouponCode, order.CouponDiscount })
            .ToListAsync(cancellationToken);
        return [.. rows.Select(row => CouponUses.Of(row.Id, row.Reference, row.CreatedAtUtc, row.Status, row.CouponCode, row.CouponDiscount))
            .OfType<CouponUseView>()];
    }

    public async Task<CustomerOrderView> GetMyOrderAsync(Guid id, Guid userAccountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var order = await db.Orders.AsNoTracking().WithDetails()
            .SingleOrDefaultAsync(item => item.Id == id && item.UserAccountId == userAccountId, cancellationToken)
            ?? throw new RetailException(404, "Order was not found.");
        return OrderMapping.ToCustomerView(order);
    }

    /// <summary>Customer-initiated cancellation: allowed only for the owner of the order while it is still New (before confirmation/reservation).</summary>
    public async Task<PlacedOrder> CancelMyOrderAsync(Guid id, Guid userAccountId, string? reason, CancellationToken cancellationToken = default)
    {
        var cleanReason = OrderRules.Optional(reason, 400, "Cancellation reason");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(id, cancellationToken);
            var order = await db.Orders.WithDetails()
                .SingleOrDefaultAsync(item => item.Id == id && item.UserAccountId == userAccountId, cancellationToken)
                ?? throw new RetailException(404, "Order was not found.");
            if (order.Status != OrderStatus.New)
                throw new RetailException(409, "Only orders awaiting confirmation can be cancelled.");
            OrderRules.EnsureCanCancel(order);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            order.Status = OrderStatus.Cancelled;
            order.UpdatedAtUtc = now;
            order.RowVersion++;
            order.Events.Add(OrderMapping.Event("CustomerCancelled", cleanReason, userAccountId, now));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new PlacedOrder(OrderMapping.ToView(order, includeContact: true, includeCosts: false), OrderMapping.ToCustomerView(order));
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<AdminOrderDetailView> GetAdminOrderDetailAsync(Guid id, bool includeSerials,
        bool includeContact = true, bool includeCosts = true, CancellationToken cancellationToken = default,
        bool canEditSerials = false, bool requireSerialOrReasonOnDelivery = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var order = await db.Orders.AsNoTracking().WithDetails()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Order was not found.");
        if (order.Status == OrderStatus.New)
            order.IsBlacklisted = await BlacklistService.MatchesAsync(db, order, cancellationToken);
        var pendingReturns = db.PendingLinkedReturns().Where(entry => entry.OrderId == id);
        var refundAmounts = await db.Orders.AsNoTracking().Where(entry => entry.Id == id)
            .Select(entry => new
            {
                entry.PaidAmount,
                entry.RefundedAmount,
                Reserved = pendingReturns.Sum(pending => pending.RefundAmount)
            })
            .SingleAsync(cancellationToken);
        var orderComponents = order.Items
            .OrderBy(item => item.Id)
            .SelectMany(item => item.Components.Select(component => (ItemId: item.Id, Component: component)))
            .ToList();
        var unitIds = orderComponents.Select(entry => entry.Component.UnitId).Distinct().ToList();
        var returned = (await db.OrderReturns.AsNoTracking()
                .Where(entry => entry.OrderId == id && entry.Status != ReturnStatus.Rejected && entry.OrderItemId != null && entry.UnitId != null)
                .Select(entry => new { OrderItemId = entry.OrderItemId!.Value, UnitId = entry.UnitId!.Value })
                .ToListAsync(cancellationToken))
            .Select(entry => (entry.OrderItemId, entry.UnitId))
            .ToHashSet();
        Dictionary<(Guid OrderItemId, Guid UnitId), ReturnedSaleStock> returnedStock = returned.Count == 0
            ? [] : await db.ReturnedSaleStockAsync(id, cancellationToken);
        var hasInvoice = await db.Invoices.AsNoTracking().AnyAsync(invoice => invoice.OrderId == id, cancellationToken);
        var warranties = (await db.Warranties.AsNoTracking()
                .Where(w => w.OrderId == id)
                .Select(w => new { w.OrderItemId, w.UnitId, w.SerialNumber })
                .ToListAsync(cancellationToken))
            .ToDictionary(w => (w.OrderItemId, w.UnitId), w => w.SerialNumber);
        var rowsById = unitIds.Count == 0
            ? new Dictionary<Guid, UnitProjection>()
            : await db.Units.AsNoTracking().Where(unit => unitIds.Contains(unit.Id))
                .Select(unit => new UnitProjection(unit.Id, unit.ProductId, unit.Name, unit.StockItem.Code, unit.Condition,
                    unit.InspectionCondition, unit.SerialNumber, unit.Status))
                .ToDictionaryAsync(unit => unit.Id, cancellationToken);
        var orderIsDeliveredOrInvoiced = hasInvoice || order.Status is OrderStatus.Delivered or OrderStatus.Completed;
        var orderAllowsSerialEdit = !hasInvoice && order.Status is OrderStatus.Confirmed or OrderStatus.Preparing or OrderStatus.Shipped;
        var units = new List<AdminOrderUnitView>(orderComponents.Count);
        foreach (var entry in orderComponents
                     .Where(entry => rowsById.ContainsKey(entry.Component.UnitId))
                     .OrderBy(entry => entry.ItemId)
                     .ThenBy(entry => returnedStock.GetValueOrDefault((entry.ItemId, entry.Component.UnitId))?.Code
                         ?? rowsById[entry.Component.UnitId].Code, StringComparer.Ordinal)
                     .ThenBy(entry => entry.Component.Id))
        {
            var component = entry.Component;
            var unit = rowsById[component.UnitId];
            returnedStock.TryGetValue((entry.ItemId, unit.Id), out var historicStock);
            string? effectiveSerial;
            if (component.SerialSnapshotCapturedAtUtc is not null)
                effectiveSerial = component.SerialNumberSnapshot;
            else if (orderIsDeliveredOrInvoiced && warranties.TryGetValue((component.OrderItemId, component.UnitId), out var warrantySerial))
                effectiveSerial = warrantySerial;
            else
                effectiveSerial = unit.SerialNumber;
            var cleanSerial = string.IsNullOrWhiteSpace(effectiveSerial) ? null : effectiveSerial.Trim();
            var hasSerial = cleanSerial is not null;
            var serialState = !hasSerial
                ? UnitSerialState.Missing
                : (includeSerials ? UnitSerialState.Present : UnitSerialState.Redacted);
            var serialEditable = canEditSerials
                && orderAllowsSerialEdit
                && component.SerialSnapshotCapturedAtUtc is null
                && unit.Status is not (UnitStatus.Returned or UnitStatus.Scrapped);
            units.Add(new AdminOrderUnitView(unit.Id, unit.ProductId, historicStock?.Name ?? unit.Name,
                historicStock?.Code ?? unit.Code, historicStock?.Condition ?? unit.Condition, unit.InspectionCondition,
                includeSerials ? cleanSerial : null, unit.Status, component.OrderItemId,
                ReturnRules.MaxRefund(component.RevenueAmount, component.DiscountAmount,
                    refundAmounts.PaidAmount, refundAmounts.RefundedAmount, refundAmounts.Reserved),
                returned.Contains((component.OrderItemId, unit.Id)),
                serialState, hasSerial, serialEditable,
                component.MissingSerialReason, component.MissingSerialRecordedByUserAccountId, component.MissingSerialRecordedAtUtc));
        }
        var withSerialCount = units.Count(u => u.HasSerial);
        var missingSerialCount = units.Count - withSerialCount;
        var documentedMissingCount = units.Count(u => !u.HasSerial && !string.IsNullOrWhiteSpace(u.MissingSerialReason));
        var summary = new OrderSerialSummaryView(units.Count, withSerialCount, missingSerialCount,
            documentedMissingCount, missingSerialCount - documentedMissingCount, missingSerialCount > 0,
            requireSerialOrReasonOnDelivery);
        return new AdminOrderDetailView(OrderMapping.ToView(order, includeContact, includeCosts), units, summary);
    }

    private sealed record UnitProjection(Guid Id, Guid? ProductId, string Name, string Code, string Condition,
        string? InspectionCondition, string? SerialNumber, string Status);
}
