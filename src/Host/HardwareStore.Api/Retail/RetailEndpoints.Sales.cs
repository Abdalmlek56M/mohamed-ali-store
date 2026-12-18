using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private static async Task<Ok<IReadOnlyList<OrderView>>> ListOrdersAsync(HttpContext context, OrderService orders, CancellationToken ct, string? status = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await orders.ListOrdersAsync(status, context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts"), ct));
    }

    private static async Task<Ok<AdminOrderDetailView>> GetOrderDetailAsync(Guid id, HttpContext context, OrderService orders, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await orders.GetAdminOrderDetailAsync(id, context.HasPermission("Inventory.ViewSerials"), context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts"), ct));
    }

    /// <summary>
    /// Status change; confirming starts the reservation from the store settings, delivering issues the invoice (numbered with the
    /// settings prefix, seller = the signed-in staff member) and the customer is emailed (confirmed, shipped, invoice) and, with an
    /// account, notified in the bell. Cashiers with Sales.FulfillStorePickup may progress Pickup orders through Confirmed/Preparing/Delivered.
    /// </summary>
    private static async Task<Results<Ok<OrderView>, ForbidHttpResult>> UpdateStatusAsync(Guid id, OrderStatusRequest request, HttpContext context, OrderStatusService statuses,
        OrderService orderQueries, StoreSettingsService settings, IdentityProfileService profiles, InvoiceService invoices, IdentityEmailOutboxWriter outbox,
        OrderLinks links, CustomerNotificationService notifications, TimeZoneInfo businessTimeZone, IWarrantyPolicy warranty, CancellationToken ct)
    {
        var canApprove = context.HasPermission("Sales.ApproveOrder");
        var canFulfillPickup = context.HasPermission("Sales.FulfillStorePickup");
        if (!canApprove && !canFulfillPickup) return TypedResults.Forbid();
        if (!canApprove)
        {
            var nextStatus = request.Status?.Trim();
            if (nextStatus is not (OrderStatus.Confirmed or OrderStatus.Preparing or OrderStatus.Delivered))
                return TypedResults.Forbid();
            var existing = await orderQueries.GetAdminOrderDetailAsync(id, includeSerials: false, includeContact: false, includeCosts: false, ct);
            if (existing.Order.FulfillmentMethod != OrderFulfillment.Pickup)
                return TypedResults.Forbid();
        }
        var actorId = context.RequireUserId();
        var store = await settings.GetAdminAsync(ct);
        var seller = request.Status?.Trim() == OrderStatus.Delivered ? await profiles.GetFullNameAsync(actorId, ct) : null;
        var canContact = context.HasPermission("Sales.ViewCustomerContact");
        var canCosts = context.HasPermission("Inventory.ViewCosts");
        var order = await statuses.UpdateStatusAsync(id, request, actorId, new ReservationPolicy(store.Sales.ReservationHours, store.Sales.ReservationAutoRelease),
            new InvoicePolicy(store.Invoice.NumberPrefix, seller, businessTimeZone), ct, includeContact: true, includeCosts: canCosts);
        // Same row version = the order was already in that status, so nothing changed and no email goes out again.
        if (order.Status != request.Status?.Trim() || order.RowVersion == request.RowVersion)
            return TypedResults.Ok(OrderMapping.Redact(order, canContact, canCosts));
        await OrderNotifications.AddAsync(notifications, order, ct);
        if (order.Status == OrderStatus.Delivered) await OrderEmails.QueueInvoiceAsync(outbox, links, order, invoices, await warranty.IsEnabledAsync(ct), ct);
        var stage = order.Status switch
        {
            OrderStatus.Confirmed => OrderEmailMessage.Confirmed,
            OrderStatus.Preparing when order.FulfillmentMethod == OrderFulfillment.Pickup => OrderEmailMessage.ReadyForPickup,
            OrderStatus.Shipped => OrderEmailMessage.Shipped,
            OrderStatus.Cancelled => OrderEmailMessage.Cancelled,
            _ => null
        };
        if (stage is not null)
            await OrderEmails.QueueAsync(outbox, links, order, stage, ct,
                cancellationReason: order.Status == OrderStatus.Cancelled ? request.Notes : null);
        return TypedResults.Ok(OrderMapping.Redact(order, canContact, canCosts));
    }

    private static async Task<Ok<OrderView>> AddPaymentAsync(Guid id, OrderPaymentRequest request, HttpContext context, OrderPaymentService payments, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await payments.AddPaymentAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    /// <summary>Courier and waybill; an empty courier takes the default courier from the shipping settings.</summary>
    private static async Task<Ok<OrderView>> SetShippingAsync(Guid id, OrderShippingRequest request, HttpContext context,
        OrderFulfillmentService fulfillment, StoreSettingsService settings, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        var courier = string.IsNullOrWhiteSpace(request.CourierName) ? (await settings.GetAdminAsync(ct)).Shipping.CourierName : request.CourierName;
        return TypedResults.Ok(await fulfillment.SetShippingAsync(id, request with { CourierName = courier }, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<OrderView>> SetReservationAsync(Guid id, OrderReservationRequest request, HttpContext context, OrderFulfillmentService fulfillment, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await fulfillment.SetReservationAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    /// <summary>The store could not reach the customer: the order timeline records it and the customer is emailed (order details, tracking link, ask to reply).</summary>
    private static async Task<Ok<OrderView>> MarkCustomerUnreachableAsync(Guid id, OrderContactRequest request, HttpContext context,
        OrderFulfillmentService fulfillment, IdentityEmailOutboxWriter outbox, OrderLinks links, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        var canContact = context.HasPermission("Sales.ViewCustomerContact");
        var canCosts = context.HasPermission("Inventory.ViewCosts");
        var order = await fulfillment.MarkCustomerUnreachableAsync(id, request, actorId, ct, includeContact: true, includeCosts: canCosts);
        await OrderEmails.QueueAsync(outbox, links, order, OrderEmailMessage.Unreachable, ct);
        return TypedResults.Ok(OrderMapping.Redact(order, canContact, canCosts));
    }

    private static async Task<Ok<IReadOnlyList<BlacklistView>>> ListBlacklistAsync(HttpContext context, BlacklistService blacklist, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await blacklist.ListAsync(ct));
    }

    private static async Task<Ok<BlacklistView>> AddBlacklistAsync(BlacklistRequest request, HttpContext context, BlacklistService blacklist, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await blacklist.AddAsync(request, actorId, ct));
    }

    private static async Task<NoContent> RemoveBlacklistAsync(Guid id, HttpContext context, BlacklistService blacklist, TrashAuditor audit, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        await blacklist.RemoveAsync(id, actorId, ct);
        await audit.DeletedAsync(BlacklistTrashSource.TrashKind, id, actorId, ct);
        return TypedResults.NoContent();
    }

    private static async Task<PosPolicy> PosPolicyAsync(HttpContext context, StoreSettingsService settings, CancellationToken ct)
    {
        var store = await settings.GetAdminAsync(ct);
        var (sales, shipping) = (store.Sales, store.Shipping);
        return new PosPolicy(sales.PosMaxDiscountPercent, context.HasPermission("Sales.OverrideMinimumPrice"),
            new ReservationPolicy(sales.ReservationHours, sales.ReservationAutoRelease), code => ShippingRateOf(shipping, code));
    }

    private static ShippingRate ShippingRateOf(ShippingSettings shipping, string governorateCode)
    {
        var quote = shipping.QuoteFor(governorateCode.Trim().ToUpperInvariant());
        return new ShippingRate(quote.Fee, quote.DeliveryTime);
    }

    private static async Task<Ok<PosPreview>> PreviewPosSaleAsync(PosSaleRequest request, HttpContext context, PosService pos, StoreSettingsService settings, CancellationToken ct) =>
        TypedResults.Ok(await pos.PreviewAsync(request, await PosPolicyAsync(context, settings, ct), context.HasPermission("Inventory.ViewCosts"), ct));

    /// <summary>Store sale: the lead source must come from the settings list.</summary>
    private static async Task<Ok<OrderView>> CreatePosSaleAsync(PosSaleRequest request, HttpContext context, PosService pos, StoreSettingsService settings, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        await EnsureLeadSourceAsync(settings, request.LeadSource, ct);
        return TypedResults.Ok(await pos.SellAsync(request, await PosPolicyAsync(context, settings, ct), actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<IReadOnlyList<PosCustomerView>>> SearchPosCustomersAsync(HttpContext context, PosService pos, CancellationToken ct, string? search = null) =>
        TypedResults.Ok(await pos.SearchCustomersAsync(search, context.HasPermission("Sales.ViewCustomerContact"), ct));

    private static async Task EnsureLeadSourceAsync(StoreSettingsService settings, string? leadSource, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(leadSource)) return;
        if (!(await settings.GetAdminAsync(ct)).LeadSources.Sources.Contains(leadSource.Trim()))
            throw new RetailException(400, "Choose the lead source from the list in the store settings.");
    }

    private static async Task<Ok<OrderView>> CompleteOrderAsync(Guid id, CompleteOrderRequest request, HttpContext context, OrderStatusService statuses, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await statuses.CompleteOrderAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<OrderView>> UpdatePaymentAsync(Guid id, PaymentStatusRequest request, HttpContext context, OrderPaymentService payments, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await payments.UpdatePaymentAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<OrderView>> WaiveDepositAsync(Guid id, WaiveDepositRequest request, HttpContext context, OrderPaymentService payments, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await payments.WaiveDepositAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<OrderView>> WaivePaymentAsync(Guid id, WaivePaymentRequest request, HttpContext context, OrderPaymentService payments, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await payments.WaivePaymentAsync(id, request, actorId, ct,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts")));
    }

    private static async Task<Ok<IReadOnlyList<ReturnView>>> ListReturnsAsync(HttpContext context, ReturnService returns, CancellationToken ct, string? status = null, string? category = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await returns.ListReturnsAsync(status, category, context.HasPermission("Sales.ViewCustomerContact"), ct));
    }

    private static async Task<Results<Ok<IReadOnlyList<ReturnLookupCandidate>>, ForbidHttpResult>> LookupReturnUnitsAsync(HttpContext context, ReturnService returns, CancellationToken ct, string? q = null)
    {
        if (!context.HasPermission("Sales.ProcessReturn") && !context.HasPermission("Sales.CreatePOS"))
            return TypedResults.Forbid();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await returns.LookupSoldUnitsAsync(q, context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewSerials"), ct));
    }

    private static async Task<Ok<ReturnView>> CreateReturnAsync(ReturnCreateRequest request, HttpContext context, ReturnService returns, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await returns.CreateReturnAsync(request, actorId, context.HasPermission("Sales.ViewCustomerContact"), ct));
    }

    private static async Task<Results<Ok<ReturnView>, ForbidHttpResult>> CreateManualReturnAsync(ManualReturnCreateRequest request, HttpContext context, ReturnService returns, CancellationToken ct)
    {
        var canProcessReturn = context.HasPermission("Sales.ProcessReturn");
        var canPos = context.HasPermission("Sales.CreatePOS");
        if (!canProcessReturn && !canPos)
            return TypedResults.Forbid();
        // Cashiers without Sales.ProcessReturn may only open manual returns linked to a real sold unit, never unbounded standalone cash refunds.
        if (!canProcessReturn && request.UnitId is null && string.IsNullOrWhiteSpace(request.ItemCodeOrSerial))
            return TypedResults.Forbid();
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await returns.CreateManualReturnAsync(request, actorId, allowStandalone: canProcessReturn,
            includeContact: context.HasPermission("Sales.ViewCustomerContact"), cancellationToken: ct));
    }

    private static async Task<Ok<ReturnView>> InspectReturnAsync(Guid id, ReturnInspectRequest request, HttpContext context,
        ReturnService returns, OrderService orders, IdentityEmailOutboxWriter outbox, OrderLinks links, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        var result = await returns.InspectReturnAsync(id, request, actorId, context.HasPermission("Sales.ViewCustomerContact"), ct);
        await OrderEmails.QueueReturnAsync(outbox, links, orders, result, ReturnEmailMessage.Approved, ct);
        return TypedResults.Ok(result);
    }

    private static async Task<Ok<ReturnView>> RejectReturnAsync(Guid id, ReturnRejectRequest request, HttpContext context,
        ReturnService returns, OrderService orders, IdentityEmailOutboxWriter outbox, OrderLinks links, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        var result = await returns.RejectReturnAsync(id, request, actorId, context.HasPermission("Sales.ViewCustomerContact"), ct);
        await OrderEmails.QueueReturnAsync(outbox, links, orders, result, ReturnEmailMessage.Rejected, ct);
        return TypedResults.Ok(result);
    }

    private static async Task<Ok<IReadOnlyList<SupplierReturnView>>> ListSupplierReturnsAsync(HttpContext context, SupplierReturnService returns, CancellationToken ct, Guid? sellerId = null, string? category = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await returns.ListAsync(sellerId, category, context.HasPermission("Inventory.ViewSerials"), ct));
    }

    private static async Task<Ok<IReadOnlyList<SupplierReturnUnitCandidate>>> ListSupplierReturnUnitsAsync(HttpContext context, SupplierReturnService returns, CancellationToken ct, Guid? purchaseId = null, string? q = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await returns.ListReturnableUnitsAsync(purchaseId, q,
            context.HasPermission("Inventory.ViewCosts"), context.HasPermission("Inventory.ViewSerials"), ct));
    }

    private static async Task<Ok<SupplierReturnView>> CreateSupplierReturnAsync(SupplierReturnCreateRequest request, HttpContext context, SupplierReturnCoordinator coordinator, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await coordinator.CreateAsync(request, actorId, context.HasPermission("Inventory.ViewSerials"), ct));
    }

    /// <summary>
    /// Website checkout (Storefront settings + published Terms + Retail, so it stays in Host): guests may order when
    /// guest checkout is on; fee, upfront part, enabled methods and the minimum come from the store settings.
    /// </summary>
    private static async Task<Ok<CustomerOrderView>> CreateCustomerOrderAsync(CheckoutRequest request, HttpContext context, OrderService orders,
        StoreSettingsService settings, ContentPolicyService policies, OfferService offers, IdentityEmailOutboxWriter outbox, OrderLinks links,
        BuilderCatalogLoader builderCatalogs, IPriceOptionSource priceOptions, CancellationToken ct)
    {
        var signedIn = context.TryGetUserId(out var accountId);
        var store = await settings.GetAdminAsync(ct);
        if (!signedIn && !store.Controls.GuestCheckoutEnabled) throw new UnauthenticatedException();
        string termsVersion;
        try
        {
            var terms = await policies.GetPublicAsync("Terms", ct);
            termsVersion = terms.VersionNumber.ToString(System.Globalization.CultureInfo.InvariantCulture);
        }
        catch (StorefrontException)
        {
            throw new RetailException(StatusCodes.Status409Conflict, "The Terms policy is not published; ordering is unavailable.");
        }
        await EnsureLeadSourceAsync(settings, request.LeadSource, ct);
        var delivery = request.FulfillmentMethod?.Trim() == OrderFulfillment.Delivery;
        if (!delivery && !store.Shipping.PickupEnabled) throw new RetailException(400, "Pickup from the store is not available.");
        var baseRate = delivery && !string.IsNullOrWhiteSpace(request.Address?.Governorate)
            ? ShippingRateOf(store.Shipping, request.Address.Governorate)
            : new ShippingRate(0m, null);
        var methods = new List<string>();
        if (store.Payment.CashOnDeliveryEnabled) methods.Add(OrderPaymentMethod.CashOnDelivery);
        if (store.Payment.InstaPayEnabled) methods.Add(OrderPaymentMethod.InstaPay);
        if (store.Payment.WalletEnabled) methods.Add(OrderPaymentMethod.Wallet);
        if (store.Payment.BankTransferEnabled) methods.Add(OrderPaymentMethod.BankTransfer);
        var activeOffers = await offers.GetActiveOfferMapAsync(ct);
        var policy = new CheckoutPolicy(signedIn ? accountId : null, termsVersion,
            subtotal => baseRate with { Fee = store.Shipping.FeeFor(baseRate.Fee, subtotal) },
            (subtotal, fee) => store.Payment.UpfrontFor(subtotal, fee, pickup: false).Total, methods, store.Controls.MinimumOrderAmount,
            await builderCatalogs.BuildPriceRuleForAsync(request.Items, ct), store.Payment.DepositFor,
            priceOptions is CatalogPriceOptionSource livePriceOptions ? await livePriceOptions.LoadFreshAsync(ct) : await priceOptions.LoadAsync(ct),
            OfferPriceForStockItem: (stockItemId, productId) => activeOffers.FindStockItem(stockItemId, productId)?.OfferPrice,
            OfferPriceForAssembly: assemblyId => activeOffers.FindAssembly(assemblyId)?.OfferPrice);
        var placed = await orders.CreateOnlineAsync(request, policy, ct);
        await OrderEmails.QueueReceivedAsync(outbox, links, placed.Order, store.Payment, ct, OrderEmails.RequestLanguage(context));
        await OrderEmails.QueueAdminOrderAlertAsync(outbox, links, store.StoreInfo, placed.Order, ct);
        return TypedResults.Ok(placed.Customer);
    }

    private static async Task<Ok<TrackingView>> GetTrackingAsync(string token, HttpContext context, OrderTrackingService tracking, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await tracking.GetAsync(token, ct));
    }

    private static async Task<Ok<TrackingView>> RateOrderAsync(string token, OrderRatingRequest request, OrderTrackingService tracking, CancellationToken ct) =>
        TypedResults.Ok(await tracking.RateAsync(token, request, ct));

    private static async Task<Ok<TrackingView>> UploadOrderTransferReceiptAsync(string token, HttpContext context, OrderTrackingService tracking,
        ICatalogMediaStorage storage, CatalogMediaOptions options, CancellationToken ct)
    {
        var orderId = await tracking.FindOrderIdByTokenAsync(token, ct);
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, ct);
        var key = await storage.SavePrivateImageAsync("order-receipts", orderId, upload, ct);
        string? previous;
        TrackingView updated;
        try { (previous, updated) = await tracking.SetTransferReceiptAsync(token, key, ct); }
        catch { await storage.DeleteStorageKeyAsync(key, CancellationToken.None); throw; }
        if (previous is not null) await storage.DeleteStorageKeyAsync(previous, ct);
        return TypedResults.Ok(updated);
    }

    private static async Task<FileStreamHttpResult> GetOrderTransferReceiptAsync(Guid id, HttpContext context, OrderTrackingService tracking,
        ICatalogMediaStorage storage, CancellationToken ct) =>
        PrivateMediaResults.Image(context, storage, await tracking.GetTransferReceiptKeyAsync(id, ct));

    private static async Task<Results<Ok<OrderView>, ForbidHttpResult>> ReviewOrderTransferReceiptAsync(Guid id, ReviewTransferReceiptRequest request,
        HttpContext context, OrderTrackingService tracking, CancellationToken ct)
    {
        if (!context.HasPermission("Finance.VerifyPayment") && !context.HasPermission("Sales.ApproveOrder"))
            return TypedResults.Forbid();
        var actorId = context.RequireUserId();
        var updated = await tracking.ReviewTransferReceiptAsync(id, request, actorId,
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewCosts"), ct);
        return TypedResults.Ok(updated);
    }

    private static async Task<Ok<IReadOnlyList<CustomerOrderView>>> ListMyOrdersAsync(HttpContext context, OrderService orders, CancellationToken ct)
    {
        var accountId = context.RequireUserId();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await orders.ListMyOrdersAsync(accountId, ct));
    }

    private static async Task<Ok<IReadOnlyList<CouponUseView>>> ListMyCouponUsesAsync(HttpContext context, OrderService orders, CancellationToken ct)
    {
        var accountId = context.RequireUserId();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await orders.ListMyCouponUsesAsync(accountId, ct));
    }

    private static async Task<Ok<CustomerOrderView>> GetMyOrderAsync(Guid id, HttpContext context, OrderService orders, CancellationToken ct)
    {
        var accountId = context.RequireUserId();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await orders.GetMyOrderAsync(id, accountId, ct));
    }

    private static async Task<Ok<CustomerOrderView>> CancelMyOrderAsync(Guid id, CustomerCancelOrderRequest? request, HttpContext context,
        OrderService orders, IdentityEmailOutboxWriter outbox, OrderLinks links, CustomerNotificationService notifications, CancellationToken ct)
    {
        var accountId = context.RequireUserId();
        var cancelled = await orders.CancelMyOrderAsync(id, accountId, request?.Reason, ct);
        await OrderNotifications.AddAsync(notifications, cancelled.Order, ct);
        await OrderEmails.QueueAsync(outbox, links, cancelled.Order, OrderEmailMessage.Cancelled, ct,
            cancellationReason: request?.Reason, language: OrderEmails.RequestLanguage(context));
        return TypedResults.Ok(cancelled.Customer);
    }
}
