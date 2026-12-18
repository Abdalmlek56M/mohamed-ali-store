namespace HardwareStore.Modules.Retail;

/// <summary>Maps an order to its API view; contact details and costs are hidden by default unless the caller may see them.</summary>
public static class OrderMapping
{
    public static OrderView ToView(StoreOrder order, bool includeContact = false, bool includeCosts = false) => new(order.Id, order.Reference,
        includeContact ? order.TrackingToken : "",
        order.UserAccountId, order.Channel, order.CustomerName, includeContact ? order.PhoneNumber : Mask(order.PhoneNumber),
        order.PhoneHasWhatsApp, includeContact ? order.CustomerEmail : null, includeContact ? AddressOf(order) : null,
        order.FulfillmentMethod, order.LeadSource, order.Usage, order.UsageNote, order.Status, order.PaymentStatus, order.PaymentMethod,
        order.PaymentRequired, order.PaymentWaivedAtUtc, order.PaymentWaivedByUserAccountId, order.PaymentWaiverReason, order.Subtotal,
        order.DeliveryFee, order.DeliveryTime, order.Total, order.UpfrontAmount, OrderRules.UpfrontDue(order), order.PaidAmount, OrderRules.Remaining(order), order.RefundedAmount,
        order.IsBlacklisted, order.ReservedUntilUtc, order.ReservationAutoRelease, order.ReservationExpiredAtUtc, order.CourierName,
        order.WaybillNumber, order.SatisfactionScore, order.SatisfactionComment, order.Notes, order.CreatedAtUtc, order.UpdatedAtUtc,
        order.RowVersion,
        order.Items.Select(item => new OrderItemView(item.Id, item.AssemblyId, item.StockItemId, item.UnitId, item.Name, item.Code,
            item.ThumbnailStorageKeySnapshot, item.Quantity, item.UnitPrice, item.LineTotal, item.DiscountAmount,
            includeCosts ? item.DirectExpenseAmount : 0m, includeCosts ? item.DirectExpenseNote : null, includeCosts ? item.NetProfit : 0m,
            item.Components.Select(component => new OrderComponentView(component.Id, component.UnitId,
                component.AllocationPercent, component.RevenueAmount, component.DiscountAmount,
                includeCosts ? component.DirectExpenseAmount : 0m, includeCosts ? component.CostAmount : 0m, includeCosts ? component.NetProfit : 0m)).ToList())).ToList(),
        order.Payments.OrderBy(payment => payment.CreatedAtUtc)
            .Select(payment => new OrderPaymentView(payment.Method, payment.Amount, payment.Note, payment.CreatedAtUtc)).ToList(),
        order.Events.OrderBy(entry => entry.CreatedAtUtc).Select(entry => new OrderEventView(entry.EventType, entry.Notes, entry.ActorUserAccountId, entry.CreatedAtUtc)).ToList(),
        order.CouponCode, order.CouponDiscount, includeContact ? order.WhatsAppNumber : null, order.DepositAmount,
        !string.IsNullOrWhiteSpace(order.TransferReceiptStorageKey), order.TransferReceiptStatus, order.TransferReceiptUploadedAtUtc,
        order.TransferReceiptReviewNote, order.TransferReceiptReviewedAtUtc);

    public static CustomerOrderView ToCustomerView(StoreOrder order) => new(order.Id, order.Reference, order.TrackingToken,
        CustomerStatus(order), order.FulfillmentMethod, order.CustomerName, order.PhoneNumber, order.CustomerEmail, AddressOf(order),
        order.PaymentMethod, order.PaymentStatus, order.Subtotal, order.DeliveryFee, order.DeliveryTime, order.Total, order.UpfrontAmount,
        OrderRules.UpfrontDue(order), order.PaidAmount, OrderRules.Remaining(order), order.RefundedAmount, order.CourierName,
        order.WaybillNumber, order.SatisfactionScore, order.CreatedAtUtc,
        order.Items.Select(item => new CustomerOrderItemView(item.Name, item.Code, item.ThumbnailStorageKeySnapshot, item.Quantity,
            item.UnitPrice, item.LineTotal, item.DiscountAmount)).ToList(),
        CustomerTimeline(order), order.CouponCode, order.CouponDiscount,
        !string.IsNullOrWhiteSpace(order.TransferReceiptStorageKey), order.TransferReceiptStatus, order.TransferReceiptUploadedAtUtc,
        order.TransferReceiptReviewNote);

    /// <summary>"Completed" stays internal (owner decision D2), so the customer sees it as delivered.</summary>
    public static string CustomerStatus(StoreOrder order) => order.Status == OrderStatus.Completed ? OrderStatus.Delivered : order.Status;

    /// <summary>Customer-facing steps: received, then every status change except "Completed".</summary>
    public static IReadOnlyList<TrackingStep> CustomerTimeline(StoreOrder order)
    {
        var steps = new List<TrackingStep> { new(OrderStatus.New, order.CreatedAtUtc) };
        steps.AddRange(order.Events.Where(entry => entry.EventType.StartsWith(StatusEventPrefix, StringComparison.Ordinal))
            .OrderBy(entry => entry.CreatedAtUtc)
            .Select(entry => new TrackingStep(entry.EventType[StatusEventPrefix.Length..], entry.CreatedAtUtc))
            .Where(step => step.Status != OrderStatus.Completed));
        return steps;
    }

    private const string StatusEventPrefix = "Status:";

    public static OrderAddress? AddressOf(StoreOrder order) => order.Governorate is null
        ? null
        : new OrderAddress(order.Governorate, order.Area, order.Street, order.Building, order.Landmark);

    public static OrderEvent Event(string type, string? notes, Guid? actorId, DateTimeOffset at) =>
        new() { Id = Guid.CreateVersion7(), EventType = type, Notes = notes, ActorUserAccountId = actorId, CreatedAtUtc = at };

    /// <summary>Redacts contact PII and unit cost/profit fields on an already-projected <see cref="OrderView"/> based on caller permissions.</summary>
    public static OrderView Redact(OrderView view, bool includeContact, bool includeCosts)
    {
        if (includeContact && includeCosts) return view;
        return view with
        {
            TrackingToken = includeContact ? view.TrackingToken : "",
            PhoneNumber = includeContact ? view.PhoneNumber : Mask(view.PhoneNumber),
            CustomerEmail = includeContact ? view.CustomerEmail : null,
            Address = includeContact ? view.Address : null,
            WhatsAppNumber = includeContact ? view.WhatsAppNumber : null,
            Items = includeCosts
                ? view.Items
                : view.Items.Select(item => item with
                {
                    DirectExpenseAmount = 0m,
                    DirectExpenseNote = null,
                    NetProfit = 0m,
                    Components = item.Components.Select(c => c with
                    {
                        DirectExpenseAmount = 0m,
                        CostAmount = 0m,
                        NetProfit = 0m
                    }).ToList()
                }).ToList()
        };
    }

    private static string Mask(string value) =>
        string.IsNullOrWhiteSpace(value) ? "—" : new string('•', Math.Min(12, Math.Max(4, value.Length)));
}
