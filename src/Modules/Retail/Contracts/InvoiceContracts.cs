namespace HardwareStore.Modules.Retail;

/// <summary>One store contact link printed on the invoice, copied at issuance (P08-DEC-02).</summary>
public sealed record InvoiceIssuerContact(string Platform, string Value);

/// <summary>
/// Store identity, terms, printed contacts and invoice display settings, frozen when the invoice is issued.
/// <see cref="PickupAddress"/> is the store pickup address shown on the document (not the customer's address).
/// </summary>
public sealed record InvoiceIssuerSnapshot(string StoreName, bool ShowBackgroundLogo, bool ShowWarrantyQr, string? TermsLine,
    IReadOnlyList<InvoiceIssuerContact> Contacts, string? PickupAddress, string? Email = null);

/// <summary>What the store settings and the signed-in staff member decide when an invoice is issued (read in Host).</summary>
public sealed record InvoicePolicy(string NumberPrefix, string? SellerName, TimeZoneInfo TimeZone,
    InvoiceIssuerSnapshot? Issuer = null, IReadOnlyDictionary<Guid, string>? CategoryNames = null);

/// <summary>One sold unit on the invoice with its issuance-time serial snapshot and warranty (never carries internal no-serial reasons).</summary>
public sealed record InvoicePartView(string Code, string Name, string Condition, string? SerialNumber, string? WarrantyLabel,
    DateTimeOffset? WarrantyEndsAtUtc, string? WarrantyStatus, Guid? CategoryId, string? Category,
    string? SerialState = null,
    [property: System.Text.Json.Serialization.JsonIgnore] bool IdentityCaptured = false);

/// <summary>
/// One order line. Code is the MA or BLD code of the line (a whole build line carries the BLD code, a stock line or a part
/// sold alone carries the MA code); BuildCode is the BLD code whenever the line belongs to a build.
/// </summary>
public sealed record InvoiceLineView(string? Code, string Name, string? BuildCode, int Quantity, decimal UnitPrice, decimal LineTotal,
    decimal Discount, IReadOnlyList<InvoicePartView> Parts, decimal? OriginalUnitPrice = null, decimal? OfferUnitPrice = null,
    decimal? OfferDiscountAmount = null, Guid? OfferId = null, string? OfferTitleAr = null, string? OfferTitleEn = null,
    DateTimeOffset? OfferAppliedAtUtc = null);

public sealed record InvoiceView(string Number, string Kind, string Status, DateTimeOffset IssuedAtUtc, string OrderReference,
    string CustomerName, string PhoneNumber, OrderAddress? Address, string FulfillmentMethod, string PaymentMethod, string? SellerName,
    IReadOnlyList<InvoiceLineView> Lines, decimal LinesTotal, decimal Discount, decimal DeliveryFee, decimal Total, decimal Paid,
    decimal Remaining, decimal Refunded, string AccessToken,
    [property: System.Text.Json.Serialization.JsonIgnore] InvoiceIssuerSnapshot? IssuerSnapshot = null);

public sealed record InvoiceSummaryView(string Number, string Kind, string Status, DateTimeOffset IssuedAtUtc, string OrderReference,
    decimal Total, string AccessToken);
/// <summary>Shareable price quote request: published items and builds only.</summary>
public sealed record QuoteRequest(IReadOnlyList<OrderLineRequest>? Items);

/// <summary>A part of a quoted build at its price inside the build.</summary>
public sealed record QuotePartView(string Code, string Name, string Condition, decimal Price);

/// <summary>Condition is the stock item's stored value; a build has no single condition, so it is null there.</summary>
public sealed record QuoteLineView(string? Code, string Name, string? Condition, int Quantity, decimal UnitPrice, decimal LineTotal,
    IReadOnlyList<QuotePartView> Parts, decimal? OriginalUnitPrice = null, decimal? OfferUnitPrice = null, decimal? OfferDiscountAmount = null,
    Guid? OfferId = null);

/// <summary>Title and Usage are filled when the quote is exactly one build.</summary>
public sealed record QuoteView(string? Title, string? Usage, IReadOnlyList<QuoteLineView> Lines, decimal Total, DateTimeOffset PricedAtUtc);
