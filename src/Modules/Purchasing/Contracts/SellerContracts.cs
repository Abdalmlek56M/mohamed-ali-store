using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Purchasing;

/// <summary>Create/update body; <paramref name="RowVersion"/> is required on update only.</summary>
public sealed record SellerRequest(string? Kind, string? Name, string? Phone, string? NationalId, string? Governorate,
    string? Area, string? Source, string? Notes, long? RowVersion = null);

/// <summary><paramref name="NationalId"/> is internal: null unless the caller may manage suppliers.</summary>
public sealed record SellerView(Guid Id, string Kind, string Name, string Phone, string? NationalId, string? Governorate,
    string? Area, string? Source, string? Notes, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, long RowVersion,
    Guid? PersonId = null, DateTimeOffset? PersonLinkedAtUtc = null, Guid? PersonLinkedByUserAccountId = null);

public sealed record SellerSummary(Guid Id, string Kind, string Name, string Phone);

public sealed record SellerLinkScanRow(Guid Id, string Kind, string Name, string Phone, Guid? PersonId,
    DateTimeOffset? PersonLinkedAtUtc, long RowVersion);

public sealed record SellerQuery(string? Search = null, string? Kind = null, bool OwedOnly = false, int Page = 1, int PageSize = 25);

public sealed record SellerListItem(Guid Id, string Kind, string Name, string Phone, string? Governorate, string? Area,
    int PurchaseCount, decimal? TotalPurchased, decimal? TotalPaid, decimal? TotalOwed, DateOnly? LastPurchaseDate,
    DateTimeOffset CreatedAtUtc, IReadOnlyList<string>? RedactedFields = null);

public sealed record SellerSummaryTotals(int TotalSellers, int? OwedSellers, decimal? TotalOwed,
    IReadOnlyList<string>? RedactedFields = null);

public sealed record SellerSummaryPage(IReadOnlyList<SellerListItem> Items, int Page, int PageSize, int Total, SellerSummaryTotals Summary);

public sealed record SellerProfileView(SellerView Seller, int PurchaseCount, decimal? TotalPurchased, decimal? TotalPaid,
    decimal? TotalOwed, DateOnly? LastPurchaseDate, IReadOnlyList<PurchaseListItem> Purchases,
    SupplierReturnTotalsView? ReturnTotals = null, IReadOnlyList<string>? RedactedFields = null,
    decimal? AvailableCredit = null, decimal? UsedCredit = null);
public sealed record SellerSaleContact(Guid Id, string Name, string Phone, long RowVersion);
