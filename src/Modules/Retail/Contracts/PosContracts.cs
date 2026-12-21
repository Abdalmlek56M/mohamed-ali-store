using System.Text.Json.Serialization;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// A store sale (ADM-POS): lines with an optional manual sale price (otherwise active eligible offers auto-apply),
/// an order-level discount, an optional coupon code, pickup or shipping (fee from the shipping settings unless staff type one),
/// one or more payments, and either confirm now (stock claimed) or save as a pending order.
/// Optional <paramref name="ExpectedSubtotal"/> and <paramref name="ExpectedCouponDiscount"/> guard against mid-sale offer/coupon drift (409 PRICE_CHANGED).
/// </summary>
public sealed record PosSaleRequest(OrderCustomer? Customer, string? FulfillmentMethod, OrderAddress? Address,
    IReadOnlyList<OrderLineRequest>? Items, decimal Discount = 0m, decimal? DeliveryFee = null,
    IReadOnlyList<PosPaymentRequest>? Payments = null, string? LeadSource = null, string? Usage = null, string? UsageNote = null,
    string? Notes = null, bool Confirm = true, string? CouponCode = null,
    decimal? ExpectedSubtotal = null, decimal? ExpectedCouponDiscount = null, string? PreviousPhone = null,
    string? IdempotencyKey = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? SupplierId = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? SupplierRowVersion = null);
public sealed record PosPaymentRequest(string? Method, decimal Amount, Guid? MoneyAccountId = null);

/// <summary>Discount limit (settings) unless the seller has the price-override permission; reservation defaults; shipping rate; live official offers.</summary>
public sealed record PosPolicy(decimal MaxDiscountPercent, bool UnlimitedDiscount, ReservationPolicy Reservation, Func<string, ShippingRate> ShippingFor,
    Func<Guid, Guid?, AppliedOfferSnapshot?>? OfferForStockItem = null, Func<Guid, AppliedOfferSnapshot?>? OfferForAssembly = null);

public sealed record PosPreview(IReadOnlyList<PosPreviewLine> Lines, decimal LinesTotal, decimal Discount, decimal Subtotal,
    decimal DeliveryFee, decimal Total, decimal? CostTotal, decimal? Profit, IReadOnlyList<string> Warnings,
    IReadOnlyList<PosReturningPart> ReturningToStock, IReadOnlyList<PartnerSharePreview>? PartnerShares = null,
    CouponCheckView? Coupon = null, bool CustomerBlacklisted = false, bool HasMissingSerials = false,
    decimal OfferDiscountTotal = 0m, decimal StaffDiscount = 0m, string? EvaluatedPhone = null,
    bool CouponChanged = false, string? CouponChangeReason = null, bool RequiresConfirmation = false);
public sealed record PosPreviewLine(string Name, string? Code, int Quantity, decimal ShownPrice, decimal SalePrice, decimal? Cost, bool BelowCost,
    decimal? OfferUnitPrice = null, decimal? OfferDiscountAmount = null, Guid? OfferId = null,
    string? OfferTitleAr = null, string? OfferTitleEn = null, DateTimeOffset? OfferEndsAtUtc = null);
/// <summary>Parts of a split build that go back to stock when the sale is confirmed.</summary>
public sealed record PosReturningPart(Guid UnitId, string Name, string Code);
/// <summary>A past buyer for the counter; <c>IsBlacklisted</c> lets the cashier be warned without the right to read the blacklist.</summary>
public sealed record PosCustomerView(string Name, string Phone, bool PhoneHasWhatsApp, string? Email, OrderAddress? Address, int OrderCount, bool IsBlacklisted = false);
public sealed record PosSupplierView(Guid Id, string Name, string Phone, long RowVersion);
public sealed record PosSupplierBuyer(Guid SellerId, Guid PersonId, Guid? UserAccountId, string Name, string Phone);
