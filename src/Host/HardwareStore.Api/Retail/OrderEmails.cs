using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>
/// Public page base URLs: tracking (<c>/t/{token}</c>, <c>Sales:TrackingBaseUrl</c>), invoice (<c>/i/{token}</c>,
/// <c>Sales:InvoiceBaseUrl</c>), the public warranty search (<c>Sales:WarrantyLookupUrl</c>) and an item page (<c>/products/{code}</c>, <c>Sales:ItemBaseUrl</c>).
/// </summary>
public sealed record OrderLinks(Uri TrackingBase, Uri InvoiceBase, Uri WarrantyLookupBase, Uri ItemBase)
{
    public static OrderLinks FromConfiguration(IConfiguration configuration) => new(
        Read(configuration, "Sales:TrackingBaseUrl", "http://localhost:3100/t/", slash: true),
        Read(configuration, "Sales:InvoiceBaseUrl", "http://localhost:3100/i/", slash: true),
        Read(configuration, "Sales:WarrantyLookupUrl", "http://localhost:3100/warranty", slash: false),
        Read(configuration, "Sales:ItemBaseUrl", "http://localhost:3100/products/", slash: true));

    private static Uri Read(IConfiguration configuration, string key, string fallback, bool slash)
    {
        var value = configuration[key] ?? fallback;
        if (slash && !value.EndsWith('/')) value += "/";
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new InvalidOperationException($"{key} must be an absolute http(s) URL.");
        return uri;
    }

    public string TrackingUrl(string token) => new Uri(TrackingBase, Uri.EscapeDataString(token)).ToString();

    public string ItemUrl(string code) => new Uri(ItemBase, Uri.EscapeDataString(code)).ToString();

    public string InvoiceUrl(string token) => new Uri(InvoiceBase, Uri.EscapeDataString(token)).ToString();

    public string AdminOrderUrl(Guid orderId) => $"{TrackingBase.GetLeftPart(UriPartial.Authority)}/admin/orders/{orderId}";

    /// <summary>Public warranty search page for the invoice QR and email.</summary>
    public string WarrantyLookupUrl() => WarrantyLookupBase.GetLeftPart(UriPartial.Path);
}

/// <summary>Queues customer order/return emails and internal admin alerts on the encrypted email outbox.</summary>
public static class OrderEmails
{
    /// <summary>Reads the preferred email language from the incoming request's Accept-Language header (Arabic default when absent).</summary>
    public static string RequestLanguage(HttpContext context)
    {
        var header = context.Request.Headers.AcceptLanguage.ToString();
        var first = header.Split(',', 2, StringSplitOptions.TrimEntries)[0];
        return first.StartsWith("en", StringComparison.OrdinalIgnoreCase) ? "en" : "ar";
    }

    public static Task QueueAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, OrderView order, string stage,
        CancellationToken cancellationToken, string? cancellationReason = null, string? language = null) =>
        EnqueueAsync(outbox, links, order, stage, null, null, cancellationToken,
            cancellationReason: cancellationReason, language: language);

    /// <summary>
    /// "Received": the order summary, plus how to pay when the order is paid by transfer, wallet, InstaPay or bank transfer
    /// and the store wrote instructions (<see cref="PaymentSettings.TransferInstructions"/>).
    /// </summary>
    public static Task QueueReceivedAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, OrderView order, PaymentSettings payment,
        CancellationToken cancellationToken, string? language = null) =>
        EnqueueAsync(outbox, links, order, OrderEmailMessage.Received, null, null, cancellationToken,
            PaymentInstructionsFor(order.PaymentMethod, payment), language: language);

    /// <summary>The store's transfer instructions when <paramref name="method"/> is paid by transfer; otherwise nothing.</summary>
    public static string? PaymentInstructionsFor(string method, PaymentSettings payment) => method switch
    {
        OrderPaymentMethod.InstaPay => payment.InstaPayInstructions ?? payment.TransferInstructions,
        OrderPaymentMethod.Wallet => payment.WalletInstructions ?? payment.TransferInstructions,
        OrderPaymentMethod.BankTransfer => payment.BankTransferInstructions ?? payment.TransferInstructions,
        _ => null
    };

    /// <summary>Delivered: sends the invoice link (number, public URL and warranty lookup link when enabled).</summary>
    public static async Task QueueInvoiceAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, OrderView order, InvoiceService invoices,
        bool warrantyEnabled, CancellationToken cancellationToken, string? language = null)
    {
        if (order.CustomerEmail is null) return;
        var invoice = await invoices.FindForOrderAsync(order.Id, cancellationToken);
        if (invoice is null) return;
        await EnqueueAsync(outbox, links, order, OrderEmailMessage.Invoiced, invoice.Value.Number, links.InvoiceUrl(invoice.Value.AccessToken),
            cancellationToken, warrantyEnabled: warrantyEnabled,
            warrantyLookupUrl: warrantyEnabled ? links.WarrantyLookupUrl() : null,
            language: language);
    }

    /// <summary>Return decision (Approved / Rejected) emailed to the customer when the return is linked to an order with an email.</summary>
    public static async Task QueueReturnAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, OrderService orders,
        ReturnView ret, string stage, CancellationToken cancellationToken, string? language = null)
    {
        if (ret.OrderId is not Guid orderId) return;
        var detail = await orders.GetAdminOrderDetailAsync(orderId, includeSerials: false, includeContact: true, includeCosts: false, cancellationToken: cancellationToken);
        var order = detail.Order;
        if (order.Status == OrderStatus.Cancelled && ret.Category == ReturnCategory.NotReceived && ret.RefundAmount == 0m) return;
        if (string.IsNullOrWhiteSpace(order.CustomerEmail)) return;
        var itemName = ret.ItemName ?? order.Items.FirstOrDefault(i => i.Id == ret.OrderItemId)?.Name ?? order.Reference;
        await outbox.EnqueueAsync(IdentityEmailOutboxWriter.ReturnUpdateKind, order.UserAccountId,
            new ReturnEmailMessage(order.CustomerEmail, order.CustomerName, order.Reference, itemName, stage,
                ret.RefundAmount, ret.InspectionNotes, links.TrackingUrl(order.TrackingToken), language),
            cancellationToken);
    }

    /// <summary>Sends an internal alert to the configured store email when a new online order is placed (skips no-reply placeholders).</summary>
    public static async Task QueueAdminOrderAlertAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, StoreInfoSettings storeInfo,
        OrderView order, CancellationToken cancellationToken)
    {
        var recipient = storeInfo.Email?.Trim();
        if (string.IsNullOrWhiteSpace(recipient) || recipient.StartsWith("no-reply@", StringComparison.OrdinalIgnoreCase))
            return;
        var itemCount = order.Items.Sum(item => item.Quantity);
        await outbox.EnqueueAsync(IdentityEmailOutboxWriter.AdminOrderAlertKind, null,
            new AdminOrderAlertMessage(recipient, order.Reference, order.CustomerName, order.PhoneNumber,
                itemCount, order.Total, order.FulfillmentMethod, order.PaymentMethod, links.AdminOrderUrl(order.Id)),
            cancellationToken);
    }

    private static async Task EnqueueAsync(IdentityEmailOutboxWriter outbox, OrderLinks links, OrderView order, string stage,
        string? invoiceNumber, string? invoiceUrl, CancellationToken cancellationToken, string? paymentInstructions = null,
        bool warrantyEnabled = true, string? cancellationReason = null, string? warrantyLookupUrl = null, string? language = null)
    {
        if (order.CustomerEmail is null) return;
        await outbox.EnqueueAsync(IdentityEmailOutboxWriter.OrderUpdateKind, order.UserAccountId,
            new OrderEmailMessage(
                order.CustomerEmail,
                order.CustomerName,
                order.Reference,
                stage,
                links.TrackingUrl(order.TrackingToken),
                order.CourierName,
                order.WaybillNumber,
                invoiceNumber,
                invoiceUrl,
                SummaryOf(order),
                paymentInstructions,
                warrantyEnabled,
                IsPickup: order.FulfillmentMethod == OrderFulfillment.Pickup,
                CancellationReason: cancellationReason,
                WarrantyLookupUrl: warrantyLookupUrl,
                Language: language),
            cancellationToken);
    }

    /// <summary>The ordered lines and the totals the customer sees on the order (pre-coupon lines/subtotal so Subtotal - CouponDiscount + DeliveryFee == Total).</summary>
    public static OrderEmailSummary SummaryOf(OrderView order)
    {
        var preCouponSubtotal = decimal.Round(order.Subtotal + order.CouponDiscount, 2);
        var useOfferAdjustedLines = order.CouponDiscount > 0m
            && decimal.Round(order.Items.Sum(item => Math.Max(0m, decimal.Round(item.LineTotal - (item.OfferDiscountAmount ?? 0m), 2))), 2) == preCouponSubtotal;
        var lines = order.Items.Select(item =>
        {
            var lineTotal = order.CouponDiscount <= 0m
                ? Math.Max(0m, decimal.Round(item.LineTotal - item.DiscountAmount, 2))
                : useOfferAdjustedLines
                    ? Math.Max(0m, decimal.Round(item.LineTotal - (item.OfferDiscountAmount ?? 0m), 2))
                    : order.Items.Count == 1
                        ? preCouponSubtotal
                        : Math.Max(0m, decimal.Round(item.LineTotal - (item.OfferDiscountAmount ?? 0m), 2));
            return new OrderEmailLine(item.Name, item.Quantity, lineTotal);
        }).ToList();
        return new OrderEmailSummary(lines, preCouponSubtotal, order.CouponDiscount, order.DeliveryFee, order.Total, order.Remaining);
    }
}
