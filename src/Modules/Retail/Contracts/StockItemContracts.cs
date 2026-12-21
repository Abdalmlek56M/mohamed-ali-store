using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

// Admin (back office). Cost, serial and partner fields are null when the caller lacks the permission.
/// <summary>The build a unit sits in: enough to group the stock list under it and link to its page.</summary>
public sealed record StockBuildRef(string Code, string Name, string Status);
public sealed record StockUnitView(Guid Id, string Status, string Condition, string? SerialNumber, decimal? AcquisitionCost,
    decimal? PartnerPercentOverride, Guid? PartnerId, Guid? AssemblyId, DateTimeOffset ReceivedAtUtc, long RowVersion, StockBuildRef? Build = null,
    bool ExcludedFromStockValue = false);
/// <summary>The new photo order: every storage key of the item, first = the main photo.</summary>
public sealed record PhotoOrderRequest(IReadOnlyList<string>? StorageKeys);
/// <summary>The ways one item is sold online when the owner chose them for it (at least one on); null on an item means "as its category".</summary>
public sealed record ItemPriceOptions(bool Alone, bool WithBoard, bool InBuild);
public sealed record StockItemAdminView(Guid Id, string Code, string Condition, Guid? CategoryId, Guid? BrandId, Guid? ProductId, string ModelName,
    decimal Price, decimal? WithBoardExtra, decimal? AloneExtra, StockItemPrices Prices, string? WarrantyLabel, int? WarrantyMonths,
    bool HasBox, bool IsHidden, bool IsPublished, string? InternalNote, IReadOnlyDictionary<string, string> Specs,
    IReadOnlyList<StockItemPhoto> Photos, int AvailableCount, int DaysInStock, DateTimeOffset CreatedAtUtc, long RowVersion,
    IReadOnlyList<StockUnitView> Units, ItemPriceOptions? PriceOptions = null, bool ExcludedFromStockValue = false,
    string? Description = null, string? DescriptionEn = null, DateTimeOffset? PublishAtUtc = null, DateTimeOffset? UnpublishAtUtc = null,
    int? MaxDisplayedCount = null, ItemPriceOptions? EffectivePriceOptions = null, bool PriceOptionsInherited = true,
    PriceTierLabels? PriceLabels = null, PriceTierLabels? InheritedPriceLabels = null,
    PriceTierLabels? EffectivePriceLabels = null, string PriceLabelsSource = PriceConfigSource.Default);
public sealed record StockItemQuery(string? Search = null, Guid? CategoryId = null, string? Condition = null, bool? Hidden = null,
    bool? InStock = null, int Page = 1, int PageSize = 50);
/// <summary>Warranty is resolved from the settings list by the caller before it reaches Retail.</summary>
public sealed record StockItemUpdate(string? ModelName, Guid? CategoryId, Guid? BrandId, Guid? ProductId, decimal Price, decimal? WithBoardExtra,
    decimal? AloneExtra, string? WarrantyLabel, int? WarrantyMonths, bool HasBox, bool IsHidden, string? InternalNote,
    IReadOnlyDictionary<string, string>? Specs, long RowVersion, ItemPriceOptions? PriceOptions = null, bool ExcludedFromStockValue = false,
    string? Description = null, string? DescriptionEn = null, DateTimeOffset? PublishAtUtc = null, DateTimeOffset? UnpublishAtUtc = null,
    int? MaxDisplayedCount = null, PriceTierLabels? PriceLabels = null);
public sealed record StockVisibilityRequest(IReadOnlyList<Guid> Ids, bool Hidden);
/// <summary>More pieces of an item already in stock: how many, what each cost, optional source and per-unit serial numbers.</summary>
public sealed record RestockRequest(int Quantity, decimal UnitCost, string? Source = null, IReadOnlyList<string>? SerialNumbers = null,
    int? MaxDisplayedCount = null);
/// <summary>Assigns, updates, or clears the serial number of one inventory unit.</summary>
public sealed record UnitSerialRequest(string? SerialNumber);

// Storefront (public). Never cost, serial, partner, internal note, or hidden items.
public sealed record StoreItemCard(string Code, string Slug, string ModelName, string Condition, Guid? CategoryId, string? WarrantyLabel,
    StockItemPrices Prices, int Available, string? ThumbnailStorageKey, string? SecondThumbnailStorageKey, DateTimeOffset ListedAtUtc,
    IReadOnlyList<string> PriceOptions, IReadOnlyDictionary<string, string> Specs, Guid? BrandId = null,
    decimal? OfferPrice = null, DateTimeOffset? OfferEndsAtUtc = null, PriceTierLabels? PriceLabels = null);
public sealed record StoreItemDetail(string Code, string Slug, string ModelName, string Condition, Guid? CategoryId, Guid? BrandId, string? WarrantyLabel,
    int? WarrantyMonths, bool HasBox, StockItemPrices Prices, int Available, IReadOnlyList<StockItemPhoto> Photos,
    IReadOnlyDictionary<string, string> Specs,
    IReadOnlyList<string> PriceOptions, string? Description = null, string? DescriptionEn = null,
    decimal? OfferPrice = null, DateTimeOffset? OfferEndsAtUtc = null, PriceTierLabels? PriceLabels = null);
/// <summary>
/// <paramref name="CategoryIds"/> is the chosen category plus its descendants (resolved from Catalog by the caller).
/// <paramref name="Specs"/> are exact spec values an item must all have (spelled as stored); <paramref name="BrandId"/> is a Catalog brand.
/// </summary>
public sealed record StoreItemQuery(string? Search = null, IReadOnlyList<Guid>? CategoryIds = null, string? Condition = null,
    bool? InStock = null, decimal? MinPrice = null, decimal? MaxPrice = null, string? Sort = null, int Page = 1, int PageSize = 24,
    IReadOnlyDictionary<string, string>? Specs = null, Guid? BrandId = null);
public sealed record StoreConditionCounts(int New, int Used);
public sealed record StoreItemPage(IReadOnlyList<StoreItemCard> Items, int Page, int PageSize, int Total, StoreConditionCounts Counts);
/// <summary>
/// A model to pick while adding stock. <paramref name="Template"/> is the stock item whose data is copied ("نسخ من منتج موجود");
/// it is null for a catalog product that was never in stock.
/// </summary>
public sealed record ModelNameSuggestion(string ModelName, Guid? CategoryId, Guid? ProductId, int ItemCount, StockItemTemplate? Template = null);
/// <summary>The facts of one stock item that a new piece of the same model reuses; price, condition, serial and cost are never copied.</summary>
public sealed record StockItemTemplate(Guid ItemId, string Code, string ModelName, Guid? CategoryId, Guid? BrandId, Guid? ProductId,
    IReadOnlyDictionary<string, string> Specs, int PhotoCount);

// Notify-me lookups (any item, including unpublished ones, by code; published and available ones by model).
public sealed record StockModelRef(string ModelName, string ModelKey, Guid? CategoryId);
/// <summary>The cheapest published item of a model that has a unit ready to sell.</summary>
public sealed record AvailableModelItem(string ModelKey, string Code, string ModelName, string Condition);

// PC builder (public). Published items only; never cost, serial or internal note.
public sealed record BuilderItemView(Guid StockItemId, string Code, string ModelName, string Condition, Guid? CategoryId,
    string? WarrantyLabel, StockItemPrices Prices, int Available, string? ThumbnailStorageKey, IReadOnlyDictionary<string, string> Specs,
    decimal? OfferPrice = null, DateTimeOffset? OfferEndsAtUtc = null, PriceTierLabels? PriceLabels = null);
/// <summary>Host-only FIFO unit cost entry for builder multi-unit offer evaluation (never returned by any HTTP endpoint).</summary>
public sealed record BuilderAvailableUnitMeta(Guid Id, decimal AcquisitionCost);
/// <summary>Host-only pricing metadata for builder evaluation (never returned by any HTTP endpoint).</summary>
public sealed record BuilderItemPricingMeta(Guid StockItemId, Guid? ProductId, decimal? MinCost, PriceOptionSet? OwnPriceOptions,
    IReadOnlyList<BuilderAvailableUnitMeta>? AvailableUnitsFifo = null);
/// <summary>A part of an existing build and the same model from free stock (null when none is free).</summary>
public sealed record BuildPartMatch(string ModelName, string Condition, Guid? CategoryId, BuilderItemView? Match);
public sealed record BuildMatchView(string Code, string Title, string? Usage, IReadOnlyList<BuildPartMatch> Parts);
