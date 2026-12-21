using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

/// <summary>Structured reason codes returned by <c>POST /api/v1/store/cart/evaluate</c> (DEC-06, P05-DEC-05) so the frontend can explain every change clearly.</summary>
public static class CartChangeReason
{
    public const string RemovedUnavailable = "RemovedUnavailable";
    public const string RemovedOutOfStock = "RemovedOutOfStock";
    public const string RemovedBundleOnly = "RemovedBundleOnly";
    public const string RemovedWithBoardOnly = "RemovedWithBoardOnly";
    public const string RemovedOptionUnavailable = "RemovedOptionUnavailable";
    public const string BundleConditionLost = "BundleConditionLost";
    public const string WithBoardConditionLost = "WithBoardConditionLost";
    public const string PriceOptionChanged = "PriceOptionChanged";
    public const string QuantityReduced = "QuantityReduced";
    public const string PriceChanged = "PriceChanged";
    public const string OfferApplied = "OfferApplied";
}

/// <summary>One client cart line submitted for stateless server-side re-pricing and availability verification.</summary>
public sealed record CartEvaluateLineRequest(
    string? Code,
    int Quantity = 1,
    string? PriceOption = null,
    decimal? ExpectedUnitPrice = null,
    string? ExpectedPriceOption = null);

/// <summary>Stateless cart evaluation request: no server cart row is created and no stock or coupon use is reserved.</summary>
public sealed record CartEvaluateRequest(
    IReadOnlyList<CartEvaluateLineRequest>? Lines,
    string? CouponCode = null,
    string? Phone = null,
    string? Governorate = null,
    string? FulfillmentMethod = null,
    decimal? ExpectedSubtotal = null,
    decimal? ExpectedCouponDiscount = null,
    string? ExpectedCouponCode = null,
    string? PreviousPhone = null);

/// <summary>Live active offer details passed from Host (Storefront) into Retail cart evaluation.</summary>
public sealed record CartActiveOffer(
    Guid OfferId,
    decimal OfferPrice,
    DateTimeOffset? EndsAtUtc,
    bool AllowBelowCost = false,
    IReadOnlySet<Guid>? ApprovedUnitIds = null,
    IReadOnlyDictionary<Guid, decimal>? ApprovedUnitMaxCosts = null);

/// <summary>Live pricing, bundle, shipping, identity, label, and payment policy resolved in Host for stateless cart evaluation.</summary>
public sealed record CartEvaluationPolicy(
    BuildPriceRule BuildPrice,
    PriceOptionRule PriceOptions,
    decimal MinimumOrder,
    decimal? FreeShippingMinimum,
    Func<decimal, ShippingRate>? ShippingFor = null,
    Func<decimal, decimal, decimal>? UpfrontFor = null,
    Func<decimal, decimal>? DepositFor = null,
    Func<Guid, Guid?, CartActiveOffer?>? OfferForStockItem = null,
    Func<Guid, CartActiveOffer?>? OfferForAssembly = null,
    Guid? CustomerUserAccountId = null,
    Func<Guid?, PriceTierLabels?, PriceTierLabels?>? PriceLabelsForItem = null,
    bool PickupEnabled = true);

/// <summary>One surviving cart line with live server-verified price, offer, option, labels, availability, and structured change reasons.</summary>
public sealed record CartEvaluatedLineView(
    string Kind,
    string Code,
    string? Slug,
    string ModelName,
    string? Condition,
    string? WarrantyLabel,
    string? ThumbnailStorageKey,
    string PriceOption,
    string? PreviousPriceOption,
    int Quantity,
    int RequestedQuantity,
    int MaxQuantity,
    decimal UnitPrice,
    decimal? PreviousUnitPrice,
    decimal OriginalUnitPrice,
    decimal? OfferUnitPrice,
    decimal? OfferDiscountAmount,
    Guid? OfferId,
    DateTimeOffset? OfferEndsAtUtc,
    decimal LineTotal,
    IReadOnlyList<string> OfferedPriceOptions,
    bool PriceChanged,
    IReadOnlyList<string> Reasons,
    PriceTierLabels? PriceLabels = null);

/// <summary>One line removed during evaluation because the item/build became unavailable, out of stock, or lost its required bundle/with-board condition.</summary>
public sealed record CartRemovedLineView(
    string Code,
    string? ModelName,
    string? PreviousPriceOption,
    int RequestedQuantity,
    string Reason);

/// <summary>Authoritative stateless server evaluation of the browser cart, including DEC-06 bundle repricing, P05-DEC-04 phone-change coupon re-evaluation, and P05-DEC-05 WithBoard 1:1 rules.</summary>
public sealed record CartEvaluationView(
    IReadOnlyList<CartEvaluatedLineView> Lines,
    IReadOnlyList<CartRemovedLineView> RemovedLines,
    bool UsesBuildPrice,
    bool BundleConditionLost,
    decimal OriginalSubtotal,
    decimal OfferDiscountTotal,
    decimal ItemsSubtotalBeforeCoupon,
    CouponCheckView? Coupon,
    decimal CouponDiscount,
    decimal Subtotal,
    decimal MinimumOrder,
    bool MeetsMinimumOrder,
    decimal? DeliveryFee,
    string? DeliveryTime,
    decimal? FreeShippingMinimum,
    decimal? FreeShippingRemaining,
    decimal Total,
    decimal UpfrontAmount,
    decimal DepositAmount,
    bool HasChanges,
    bool RequiresCustomerConfirmation,
    bool CanCheckout,
    DateTimeOffset EvaluatedAtUtc,
    bool WithBoardConditionLost = false,
    int QualifyingBoardCount = 0,
    string? EvaluatedPhone = null,
    bool CouponChanged = false,
    string? CouponChangeReason = null);
