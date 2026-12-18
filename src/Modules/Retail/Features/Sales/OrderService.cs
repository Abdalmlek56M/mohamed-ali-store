using Microsoft.EntityFrameworkCore;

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
    /// </summary>
    public async Task<PlacedOrder> CreateOnlineAsync(CheckoutRequest request, CheckoutPolicy policy, CancellationToken cancellationToken = default)
    {
        if (request.TermsAccepted != true) throw new RetailException(400, "Terms and Privacy consent is required.");
        var fulfillment = OrderRules.Fulfillment(request.FulfillmentMethod);
        var address = OrderRules.Address(request.Address, fulfillment);
        var method = OrderRules.PaymentMethod(request.PaymentMethod, OrderChannel.Online);
        if (!policy.PaymentMethods.Contains(method)) throw new RetailException(400, "This payment method is not available.");
        var (usage, usageNote) = OrderUsage.Parse(request.Usage, request.UsageNote);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var items = await OrderDrafting.PriceLinesAsync(db, request.Items, OrderChannel.Online, policy.BuildPrice, cancellationToken,
            now, policy.PriceOptions, policy.OfferPriceForStockItem, policy.OfferPriceForAssembly);
        var itemsTotal = items.Sum(item => item.LineTotal - item.DiscountAmount);
        if (itemsTotal < policy.MinimumOrder) throw new RetailException(400, $"The minimum order is {policy.MinimumOrder:0.##} EGP.");
        var coupon = await CouponRedemption.RedeemAsync(db, request.CouponCode, request.Customer?.Phone, items, now, cancellationToken);
        var shipping = policy.ShippingFor(items.Sum(item => item.LineTotal - item.DiscountAmount));
        var order = OrderDrafting.NewOrder(request.Customer, fulfillment, address, OrderChannel.Online, items, shipping, now);
        CouponRedemption.Stamp(order, coupon);
        order.UserAccountId = policy.UserAccountId;
        order.PaymentMethod = method;
        order.PaymentRequired = fulfillment == OrderFulfillment.Delivery;
        order.UpfrontAmount = fulfillment == OrderFulfillment.Delivery ? policy.UpfrontFor(order.Subtotal, shipping.Fee) : 0m;
        order.DepositAmount = fulfillment == OrderFulfillment.Delivery ? Math.Min(policy.DepositFor?.Invoke(order.Subtotal) ?? 0m, order.UpfrontAmount) : 0m;
        order.LeadSource = OrderRules.Optional(request.LeadSource, 60, "Lead source");
        order.Usage = usage;
        order.UsageNote = usageNote;
        order.Notes = OrderRules.Optional(request.Notes, 2000, "Notes");
        order.TermsAcceptedAtUtc = now;
        order.TermsPolicyVersion = policy.TermsPolicyVersion;
        order.IsBlacklisted = await BlacklistService.MatchesAsync(db, order, cancellationToken);
        order.Events.Add(OrderMapping.Event("OrderCreated", OrderChannel.Online, policy.UserAccountId, now));
        db.Orders.Add(order);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new PlacedOrder(OrderMapping.ToView(order, includeContact: true, includeCosts: false), OrderMapping.ToCustomerView(order));
    }

    public async Task<IReadOnlyList<OrderView>> ListOrdersAsync(string? status, bool includeContact = true, bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.Orders.AsNoTracking().WithDetails().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) { var value = status.Trim(); query = query.Where(order => order.Status == value); }
        return (await query.OrderByDescending(order => order.CreatedAtUtc).Take(300).ToListAsync(cancellationToken))
            .Select(order => OrderMapping.ToView(order, includeContact, includeCosts)).ToList();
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
        bool includeContact = true, bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var order = await db.Orders.AsNoTracking().WithDetails()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Order was not found.");
        var components = order.Items.SelectMany(item => item.Components).GroupBy(component => component.UnitId).ToDictionary(group => group.Key, group => group.First());
        var unitIds = components.Keys.ToList();
        var returned = (await db.OrderReturns.AsNoTracking()
                .Where(entry => entry.OrderId == id && entry.Status != ReturnStatus.Rejected && entry.OrderItemId != null && entry.UnitId != null)
                .Select(entry => new { OrderItemId = entry.OrderItemId!.Value, UnitId = entry.UnitId!.Value })
                .ToListAsync(cancellationToken))
            .Select(entry => (entry.OrderItemId, entry.UnitId))
            .ToHashSet();
        var rows = await db.Units.AsNoTracking().Where(unit => unitIds.Contains(unit.Id))
            .Select(unit => new { unit.Id, unit.ProductId, unit.Name, Code = unit.StockItem.Code, unit.Condition, unit.InspectionCondition, unit.SerialNumber, unit.Status })
            .ToListAsync(cancellationToken);
        var units = rows.Select(unit =>
        {
            var component = components[unit.Id];
            return new AdminOrderUnitView(unit.Id, unit.ProductId, unit.Name, unit.Code, unit.Condition, unit.InspectionCondition,
                includeSerials ? unit.SerialNumber : null, unit.Status, component.OrderItemId,
                Math.Max(0, component.RevenueAmount - component.DiscountAmount), returned.Contains((component.OrderItemId, unit.Id)));
        }).ToList();
        return new AdminOrderDetailView(OrderMapping.ToView(order, includeContact, includeCosts), units);
    }
}
