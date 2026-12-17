using System.Text.Json;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

public static class OfferStatus
{
    public const string Draft = "Draft";
    public const string Published = "Published";
    public const string Cancelled = "Cancelled";
}

public static class OfferItemKind
{
    public const string Product = "Product";
    public const string StockItem = "StockItem";
    public const string Assembly = "Assembly";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Product, StockItem, Assembly
    };
}

public static class OfferDiscountType
{
    public const string FixedPrice = "FixedPrice";
    public const string FixedAmount = "FixedAmount";
    public const string Percent = "Percent";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        FixedPrice, FixedAmount, Percent
    };
}

public sealed class Offer
{
    public Guid Id { get; set; }
    public required string TitleAr { get; set; }
    public required string TitleEn { get; set; }
    public string? DescriptionAr { get; set; }
    public string? DescriptionEn { get; set; }
    public DateTimeOffset StartsAtUtc { get; set; }
    public DateTimeOffset? EndsAtUtc { get; set; }
    public required string Status { get; set; } = OfferStatus.Draft;
    public int Priority { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
    public ICollection<OfferItem> Items { get; set; } = new List<OfferItem>();
}

public sealed class OfferItem
{
    public Guid Id { get; set; }
    public Guid OfferId { get; set; }
    /// <summary>Target entity ID: a Catalog Product, a Retail StockItem, or a Ready Build Assembly (governed by <see cref="ItemKind"/>).</summary>
    public Guid ProductId { get; set; }
    public string ItemKind { get; set; } = OfferItemKind.Product;
    public string DiscountType { get; set; } = OfferDiscountType.FixedPrice;
    public decimal DiscountValue { get; set; }
    public decimal OfferPrice { get; set; }
    public int SortOrder { get; set; }
    public Offer Offer { get; set; } = null!;
}

public sealed record OfferItemView(
    Guid ProductId,
    string ProductName,
    string ProductSlug,
    string ProductSku,
    decimal BasePrice,
    decimal OfferPrice,
    string? ThumbnailStorageKey,
    string? CategorySlug,
    int SortOrder,
    string ItemKind = OfferItemKind.Product,
    string DiscountType = OfferDiscountType.FixedPrice,
    decimal DiscountValue = 0);

public sealed record OfferView(
    Guid Id,
    string TitleAr,
    string TitleEn,
    string? DescriptionAr,
    string? DescriptionEn,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    string Status,
    int Priority,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    long RowVersion,
    IReadOnlyList<OfferItemView> Items);

public sealed record OfferItemInput(
    Guid ProductId,
    decimal OfferPrice,
    string? ItemKind = null,
    string? DiscountType = null,
    decimal? DiscountValue = null);

public sealed record OfferInput(
    string? TitleAr,
    string? TitleEn,
    string? DescriptionAr,
    string? DescriptionEn,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    int Priority,
    IReadOnlyList<OfferItemInput>? Items);

public sealed record OfferUpdateRequest(
    string? TitleAr,
    string? TitleEn,
    string? DescriptionAr,
    string? DescriptionEn,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    int Priority,
    IReadOnlyList<OfferItemInput>? Items,
    long RowVersion);

public sealed record ActiveOfferMatch(
    Guid OfferId,
    string TitleAr,
    string TitleEn,
    decimal OfferPrice,
    DateTimeOffset? EndsAtUtc);

public sealed record ActiveOfferMap(
    IReadOnlyDictionary<Guid, ActiveOfferMatch> ByStockItemId,
    IReadOnlyDictionary<string, ActiveOfferMatch> ByStockItemCode,
    IReadOnlyDictionary<Guid, ActiveOfferMatch> ByProductId,
    IReadOnlyDictionary<Guid, ActiveOfferMatch> ByAssemblyId,
    IReadOnlyDictionary<string, ActiveOfferMatch> ByAssemblyCode)
{
    public static readonly ActiveOfferMap Empty = new(
        new Dictionary<Guid, ActiveOfferMatch>(),
        new Dictionary<string, ActiveOfferMatch>(StringComparer.OrdinalIgnoreCase),
        new Dictionary<Guid, ActiveOfferMatch>(),
        new Dictionary<Guid, ActiveOfferMatch>(),
        new Dictionary<string, ActiveOfferMatch>(StringComparer.OrdinalIgnoreCase));

    public ActiveOfferMatch? FindStockItem(Guid stockItemId, Guid? productId) =>
        ByStockItemId.TryGetValue(stockItemId, out var direct) ? direct
        : productId is Guid pid && ByProductId.TryGetValue(pid, out var byProduct) ? byProduct
        : null;

    public ActiveOfferMatch? FindStockItemByCode(string code) =>
        ByStockItemCode.TryGetValue(code, out var match) ? match : null;

    public ActiveOfferMatch? FindAssembly(Guid assemblyId) =>
        ByAssemblyId.TryGetValue(assemblyId, out var match) ? match : null;

    public ActiveOfferMatch? FindAssemblyByCode(string code) =>
        ByAssemblyCode.TryGetValue(code, out var match) ? match : null;
}

public sealed record PublicOfferView(
    Guid Id,
    string TitleAr,
    string TitleEn,
    string? DescriptionAr,
    string? DescriptionEn,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    IReadOnlyList<OfferItemView> Items);

public static class OfferModelConfiguration
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<Offer>(entity =>
        {
            entity.ToTable("offers", table =>
            {
                table.HasCheckConstraint("ck_offers_status", "status IN ('Draft','Published','Cancelled')");
                table.HasCheckConstraint("ck_offers_window", "ends_at_utc IS NULL OR ends_at_utc > starts_at_utc");
            });
            entity.HasKey(offer => offer.Id);
            entity.Property(offer => offer.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(offer => offer.TitleAr).HasColumnName("title_ar").HasMaxLength(200).IsRequired();
            entity.Property(offer => offer.TitleEn).HasColumnName("title_en").HasMaxLength(200).IsRequired();
            entity.Property(offer => offer.DescriptionAr).HasColumnName("description_ar").HasMaxLength(1000);
            entity.Property(offer => offer.DescriptionEn).HasColumnName("description_en").HasMaxLength(1000);
            entity.Property(offer => offer.StartsAtUtc).HasColumnName("starts_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.EndsAtUtc).HasColumnName("ends_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.Status).HasColumnName("status").HasMaxLength(16).IsRequired();
            entity.Property(offer => offer.Priority).HasColumnName("priority").HasDefaultValue(0);
            entity.Property(offer => offer.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.UpdatedAtUtc).HasColumnName("updated_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.RowVersion).HasColumnName("row_version").HasDefaultValue(1L).IsConcurrencyToken();
            entity.HasIndex(offer => new { offer.Status, offer.StartsAtUtc })
                .HasDatabaseName("ix_offers_status_start");
            entity.HasMany(offer => offer.Items).WithOne(item => item.Offer)
                .HasForeignKey(item => item.OfferId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<OfferItem>(entity =>
        {
            entity.ToTable("offer_items", table =>
            {
                table.HasCheckConstraint("ck_offer_items_price", "offer_price > 0");
                table.HasCheckConstraint("ck_offer_items_kind", "item_kind IN ('Product','StockItem','Assembly')");
                table.HasCheckConstraint("ck_offer_items_discount_type", "discount_type IN ('FixedPrice','FixedAmount','Percent')");
            });
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(item => item.OfferId).HasColumnName("offer_id");
            entity.Property(item => item.ProductId).HasColumnName("product_id");
            entity.Property(item => item.ItemKind).HasColumnName("item_kind").HasMaxLength(16).HasDefaultValue(OfferItemKind.Product).IsRequired();
            entity.Property(item => item.DiscountType).HasColumnName("discount_type").HasMaxLength(16).HasDefaultValue(OfferDiscountType.FixedPrice).IsRequired();
            entity.Property(item => item.DiscountValue).HasColumnName("discount_value").HasPrecision(18, 2).HasDefaultValue(0m);
            entity.Property(item => item.OfferPrice).HasColumnName("offer_price").HasPrecision(18, 2);
            entity.Property(item => item.SortOrder).HasColumnName("sort_order").HasDefaultValue(0);
            entity.HasIndex(item => new { item.OfferId, item.ProductId }).IsUnique()
                .HasDatabaseName("ux_offer_items_offer_product");
        });
    }
}

public sealed class OfferService(
    IDbContextFactory<StorefrontDbContext> contextFactory,
    TimeProvider timeProvider)
{
    public async Task<IReadOnlyList<PublicOfferView>> GetPublicAsync(
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var offers = await db.Offers.AsNoTracking()
            .Include(offer => offer.Items)
            .Where(offer => offer.Status == OfferStatus.Published &&
                            offer.StartsAtUtc <= now &&
                            (offer.EndsAtUtc == null || offer.EndsAtUtc >= now))
            .OrderByDescending(offer => offer.Priority)
            .ThenByDescending(offer => offer.StartsAtUtc)
            .ToListAsync(cancellationToken);
        var views = new List<PublicOfferView>();
        var costContext = await LoadOfferCostContextAsync(db, offers.SelectMany(o => o.Items), cancellationToken);
        foreach (var offer in offers)
        {
            var items = await MapItemsAsync(db, offer.Items, cancellationToken, costContext);
            if (items.Count > 0)
                views.Add(new PublicOfferView(
                    offer.Id, offer.TitleAr, offer.TitleEn, offer.DescriptionAr, offer.DescriptionEn,
                    offer.StartsAtUtc, offer.EndsAtUtc, items));
        }
        return views;
    }

    /// <summary>Fast lookup map of active published offer prices keyed by target ID and public code (highest priority wins).</summary>
    public async Task<ActiveOfferMap> GetActiveOfferMapAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var offers = await db.Offers.AsNoTracking()
            .Include(offer => offer.Items)
            .Where(offer => offer.Status == OfferStatus.Published &&
                            offer.StartsAtUtc <= now &&
                            (offer.EndsAtUtc == null || offer.EndsAtUtc >= now))
            .OrderByDescending(offer => offer.Priority)
            .ThenByDescending(offer => offer.StartsAtUtc)
            .ToListAsync(cancellationToken);
        if (offers.Count == 0) return ActiveOfferMap.Empty;

        var stockIds = offers.SelectMany(o => o.Items).Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).Distinct().ToArray();
        var assemblyIds = offers.SelectMany(o => o.Items).Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).Distinct().ToArray();
        var productIds = offers.SelectMany(o => o.Items).Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).Distinct().ToArray();

        var stockItemsById = stockIds.Length == 0
            ? new Dictionary<Guid, OfferStockItemReference>()
            : await db.OfferStockItems.AsNoTracking().Where(s => stockIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);
        var assembliesById = assemblyIds.Length == 0
            ? new Dictionary<Guid, OfferAssemblyReference>()
            : await db.OfferAssemblies.AsNoTracking().Where(a => assemblyIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);
        var productsById = productIds.Length == 0
            ? new Dictionary<Guid, WishlistProductReference>()
            : await db.WishlistProducts.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, cancellationToken);
        var productStockItems = productIds.Length == 0
            ? new Dictionary<Guid, List<OfferStockItemReference>>()
            : (await db.OfferStockItems.AsNoTracking()
                .Where(s => s.ProductId != null && productIds.Contains(s.ProductId.Value) && !s.IsHidden)
                .ToListAsync(cancellationToken))
                .GroupBy(x => x.ProductId!.Value)
                .ToDictionary(g => g.Key, g => g.ToList());

        var costTargets = offers.SelectMany(o => o.Items)
            .Concat(productStockItems.Values.SelectMany(list => list.Select(s => new OfferItem { ProductId = s.Id, ItemKind = OfferItemKind.StockItem })));
        var costContext = await LoadOfferCostContextAsync(db, costTargets, cancellationToken);

        var byStockId = new Dictionary<Guid, ActiveOfferMatch>();
        var byStockCode = new Dictionary<string, ActiveOfferMatch>(StringComparer.OrdinalIgnoreCase);
        var byProductId = new Dictionary<Guid, ActiveOfferMatch>();
        var byAssemblyId = new Dictionary<Guid, ActiveOfferMatch>();
        var byAssemblyCode = new Dictionary<string, ActiveOfferMatch>(StringComparer.OrdinalIgnoreCase);

        foreach (var offer in offers)
        {
            foreach (var item in offer.Items)
            {
                if (item.ItemKind == OfferItemKind.StockItem)
                {
                    if (!stockItemsById.TryGetValue(item.ProductId, out var stock)) continue;
                    var shown = stock.Price + (stock.AloneExtra ?? 0m);
                    var effective = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(item.ItemKind, item.ProductId), shown);
                    if (effective is null) continue;
                    var match = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effective.Value, offer.EndsAtUtc);
                    byStockId.TryAdd(item.ProductId, match);
                    byStockCode.TryAdd(stock.Code, match);
                }
                else if (item.ItemKind == OfferItemKind.Assembly)
                {
                    if (!assembliesById.TryGetValue(item.ProductId, out var build)) continue;
                    var effective = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(item.ItemKind, item.ProductId), build.SalePrice);
                    if (effective is null) continue;
                    var match = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effective.Value, offer.EndsAtUtc);
                    byAssemblyId.TryAdd(item.ProductId, match);
                    byAssemblyCode.TryAdd(build.Code, match);
                }
                else
                {
                    if (productsById.TryGetValue(item.ProductId, out var product))
                    {
                        var effectiveProd = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(item.ItemKind, item.ProductId), product.BasePrice);
                        if (effectiveProd is not null)
                            byProductId.TryAdd(item.ProductId, new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effectiveProd.Value, offer.EndsAtUtc));
                    }
                    if (productStockItems.TryGetValue(item.ProductId, out var stockList))
                    {
                        foreach (var stock in stockList)
                        {
                            var shown = stock.Price + (stock.AloneExtra ?? 0m);
                            var effectiveStock = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(OfferItemKind.StockItem, stock.Id), shown);
                            if (effectiveStock is null) continue;
                            var stockMatch = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effectiveStock.Value, offer.EndsAtUtc);
                            byStockId.TryAdd(stock.Id, stockMatch);
                            byStockCode.TryAdd(stock.Code, stockMatch);
                        }
                    }
                }
            }
        }

        return new ActiveOfferMap(byStockId, byStockCode, byProductId, byAssemblyId, byAssemblyCode);
    }

    public async Task<IReadOnlyList<OfferView>> ListAdminAsync(
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offers = await db.Offers.AsNoTracking()
            .Include(offer => offer.Items)
            .OrderByDescending(offer => offer.UpdatedAtUtc)
            .ToListAsync(cancellationToken);
        var views = new List<OfferView>();
        foreach (var offer in offers)
            views.Add(await MapAsync(db, offer, cancellationToken));
        return views;
    }

    public async Task<OfferView> CreateAsync(
        OfferInput input,
        CancellationToken cancellationToken = default)
    {
        var normalized = await NormalizeAsync(input, cancellationToken);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var offer = new Offer
        {
            Id = Guid.CreateVersion7(),
            TitleAr = normalized.TitleAr,
            TitleEn = normalized.TitleEn,
            DescriptionAr = normalized.DescriptionAr,
            DescriptionEn = normalized.DescriptionEn,
            StartsAtUtc = normalized.StartsAtUtc,
            EndsAtUtc = normalized.EndsAtUtc,
            Priority = normalized.Priority,
            Status = OfferStatus.Draft,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        foreach (var item in normalized.Items)
        {
            offer.Items.Add(new OfferItem
            {
                Id = Guid.CreateVersion7(),
                ProductId = item.ProductId,
                ItemKind = item.ItemKind,
                DiscountType = item.DiscountType,
                DiscountValue = item.DiscountValue,
                OfferPrice = item.OfferPrice,
                SortOrder = item.SortOrder
            });
        }
        db.Offers.Add(offer);
        await db.SaveChangesAsync(cancellationToken);
        return await MapAsync(db, offer, cancellationToken);
    }

    public async Task<OfferView> UpdateAsync(
        Guid id,
        OfferUpdateRequest request,
        CancellationToken cancellationToken = default)
    {
        var normalized = await NormalizeAsync(new OfferInput(
            request.TitleAr, request.TitleEn, request.DescriptionAr, request.DescriptionEn,
            request.StartsAtUtc, request.EndsAtUtc, request.Priority, request.Items), cancellationToken);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offer = await db.Offers.Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Offer was not found.");
        if (offer.Status == OfferStatus.Cancelled)
            throw new StorefrontException(409, "A cancelled offer cannot be edited.");
        if (offer.RowVersion != request.RowVersion)
            throw new StorefrontException(409, "The offer was changed by another user.");
        offer.TitleAr = normalized.TitleAr;
        offer.TitleEn = normalized.TitleEn;
        offer.DescriptionAr = normalized.DescriptionAr;
        offer.DescriptionEn = normalized.DescriptionEn;
        offer.StartsAtUtc = normalized.StartsAtUtc;
        offer.EndsAtUtc = normalized.EndsAtUtc;
        offer.Priority = normalized.Priority;
        offer.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        offer.RowVersion++;
        db.OfferItems.RemoveRange(offer.Items);
        offer.Items.Clear();
        foreach (var item in normalized.Items)
        {
            offer.Items.Add(new OfferItem
            {
                Id = Guid.CreateVersion7(),
                OfferId = offer.Id,
                ProductId = item.ProductId,
                ItemKind = item.ItemKind,
                DiscountType = item.DiscountType,
                DiscountValue = item.DiscountValue,
                OfferPrice = item.OfferPrice,
                SortOrder = item.SortOrder
            });
        }
        await db.SaveChangesAsync(cancellationToken);
        return await MapAsync(db, offer, cancellationToken);
    }

    public async Task<OfferView> SetPublishedAsync(
        Guid id,
        bool published,
        long rowVersion,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offer = await db.Offers.Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Offer was not found.");
        if (offer.Status == OfferStatus.Cancelled)
            throw new StorefrontException(409, "A cancelled offer cannot be published.");
        if (offer.RowVersion != rowVersion)
            throw new StorefrontException(409, "The offer was changed by another user.");
        if (published)
        {
            var productIds = offer.Items.Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).ToArray();
            if (productIds.Length > 0)
            {
                var publishedProducts = await db.WishlistProducts.AsNoTracking()
                    .Where(p => productIds.Contains(p.Id) && p.Status == "Published")
                    .Select(p => p.Id)
                    .ToListAsync(cancellationToken);
                if (productIds.Any(pid => !publishedProducts.Contains(pid)))
                    throw new StorefrontException(400, "Every offer item must reference a published product.");
            }
            var stockIds = offer.Items.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).ToArray();
            if (stockIds.Length > 0)
            {
                var visibleStock = await db.OfferStockItems.AsNoTracking()
                    .Where(s => stockIds.Contains(s.Id) && !s.IsHidden)
                    .Select(s => s.Id)
                    .ToListAsync(cancellationToken);
                if (stockIds.Any(sid => !visibleStock.Contains(sid)))
                    throw new StorefrontException(400, "Every stock item in an offer must be visible in the store.");
            }
            var buildIds = offer.Items.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).ToArray();
            if (buildIds.Length > 0)
            {
                var publishedBuilds = await db.OfferAssemblies.AsNoTracking()
                    .Where(a => buildIds.Contains(a.Id) && a.Status == "Published")
                    .Select(a => a.Id)
                    .ToListAsync(cancellationToken);
                if (buildIds.Any(bid => !publishedBuilds.Contains(bid)))
                    throw new StorefrontException(400, "Every ready build in an offer must be published.");
            }
            var costContext = await LoadOfferCostContextAsync(db, offer.Items, cancellationToken);
            foreach (var item in offer.Items)
            {
                var minCost = costContext.MinCostFor(item.ItemKind, item.ProductId);
                if (OfferPriceFloor.IsBelowCost(item.OfferPrice, minCost))
                    throw new StorefrontException(400, $"Offer price ({item.OfferPrice:0.##}) cannot be below the minimum acquisition cost ({minCost:0.##}).");
            }
        }
        offer.Status = published ? OfferStatus.Published : OfferStatus.Draft;
        offer.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        offer.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return await MapAsync(db, offer, cancellationToken);
    }

    public async Task<OfferView> CancelAsync(
        Guid id,
        long rowVersion,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offer = await db.Offers.Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Offer was not found.");
        if (offer.Status == OfferStatus.Cancelled)
            return await MapAsync(db, offer, cancellationToken);
        if (offer.RowVersion != rowVersion)
            throw new StorefrontException(409, "The offer was changed by another user.");
        offer.Status = OfferStatus.Cancelled;
        offer.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        offer.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return await MapAsync(db, offer, cancellationToken);
    }

    private static async Task<OfferView> MapAsync(
        StorefrontDbContext db,
        Offer offer,
        CancellationToken cancellationToken) =>
        new(
            offer.Id,
            offer.TitleAr,
            offer.TitleEn,
            offer.DescriptionAr,
            offer.DescriptionEn,
            offer.StartsAtUtc,
            offer.EndsAtUtc,
            offer.Status,
            offer.Priority,
            offer.CreatedAtUtc,
            offer.UpdatedAtUtc,
            offer.RowVersion,
            await MapItemsAsync(db, offer.Items, cancellationToken));

    private static async Task<IReadOnlyList<OfferItemView>> MapItemsAsync(
        StorefrontDbContext db,
        IEnumerable<OfferItem> items,
        CancellationToken cancellationToken,
        OfferCostContext? publicCostFloor = null)
    {
        var list = items.OrderBy(item => item.SortOrder).ToList();
        if (list.Count == 0)
            return [];

        var productIds = list.Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).Distinct().ToArray();
        var stockIds = list.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).Distinct().ToArray();
        var assemblyIds = list.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).Distinct().ToArray();

        var products = productIds.Length == 0
            ? new Dictionary<Guid, WishlistProductReference>()
            : await db.WishlistProducts.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, cancellationToken);
        var imageKeys = productIds.Length == 0
            ? new Dictionary<Guid, string>()
            : (await db.WishlistProductImages.AsNoTracking().Where(img => productIds.Contains(img.ProductId)).OrderByDescending(img => img.IsPrimary).ToListAsync(cancellationToken))
                .GroupBy(img => img.ProductId).ToDictionary(g => g.Key, g => g.First().ThumbnailStorageKey);

        var stockItems = stockIds.Length == 0
            ? new Dictionary<Guid, OfferStockItemReference>()
            : await db.OfferStockItems.AsNoTracking().Where(s => stockIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);

        var assemblies = assemblyIds.Length == 0
            ? new Dictionary<Guid, OfferAssemblyReference>()
            : await db.OfferAssemblies.AsNoTracking().Where(a => assemblyIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);

        var categoryIds = products.Values.Select(p => p.CategoryId)
            .Concat(stockItems.Values.Where(s => s.CategoryId.HasValue).Select(s => s.CategoryId!.Value))
            .Distinct().ToArray();
        var categories = categoryIds.Length == 0
            ? new Dictionary<Guid, string>()
            : await db.WishlistCategories.AsNoTracking().Where(c => categoryIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Slug, cancellationToken);

        var views = new List<OfferItemView>();
        foreach (var item in list)
        {
            if (item.ItemKind == OfferItemKind.Assembly && assemblies.TryGetValue(item.ProductId, out var build))
            {
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.Assembly, item.ProductId), build.SalePrice);
                if (effectivePrice is null) continue;
                var title = !string.IsNullOrWhiteSpace(build.PublicTitleAr) ? build.PublicTitleAr
                    : !string.IsNullOrWhiteSpace(build.PublicTitleEn) ? build.PublicTitleEn
                    : build.Name;
                views.Add(new OfferItemView(
                    build.Id,
                    title,
                    build.Code,
                    build.Code,
                    build.SalePrice,
                    effectivePrice.Value,
                    FirstThumbFromJson(build.PhotosJson),
                    null,
                    item.SortOrder,
                    OfferItemKind.Assembly,
                    item.DiscountType,
                    item.DiscountValue));
            }
            else if (item.ItemKind == OfferItemKind.StockItem && stockItems.TryGetValue(item.ProductId, out var stock))
            {
                var basePrice = stock.Price + (stock.AloneExtra ?? 0m);
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.StockItem, item.ProductId), basePrice);
                if (effectivePrice is null) continue;
                views.Add(new OfferItemView(
                    stock.Id,
                    stock.ModelName,
                    stock.Slug,
                    stock.Code,
                    basePrice,
                    effectivePrice.Value,
                    FirstThumbFromJson(stock.PhotosJson),
                    stock.CategoryId.HasValue ? categories.GetValueOrDefault(stock.CategoryId.Value) : null,
                    item.SortOrder,
                    OfferItemKind.StockItem,
                    item.DiscountType,
                    item.DiscountValue));
            }
            else if (products.TryGetValue(item.ProductId, out var product))
            {
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.Product, item.ProductId), product.BasePrice);
                if (effectivePrice is null) continue;
                views.Add(new OfferItemView(
                    product.Id,
                    product.Name,
                    product.Slug,
                    product.Sku,
                    product.BasePrice,
                    effectivePrice.Value,
                    imageKeys.GetValueOrDefault(product.Id),
                    categories.GetValueOrDefault(product.CategoryId),
                    item.SortOrder,
                    OfferItemKind.Product,
                    item.DiscountType,
                    item.DiscountValue));
            }
        }
        return views;
    }

    private static string? FirstThumbFromJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0)
                return null;
            var first = doc.RootElement[0];
            if (first.TryGetProperty("thumbnailStorageKey", out var thumb) && thumb.ValueKind == JsonValueKind.String)
                return thumb.GetString();
            if (first.TryGetProperty("ThumbnailStorageKey", out var thumbPascal) && thumbPascal.ValueKind == JsonValueKind.String)
                return thumbPascal.GetString();
            if (first.TryGetProperty("storageKey", out var key) && key.ValueKind == JsonValueKind.String)
                return key.GetString();
            return null;
        }
        catch { return null; }
    }

    private async Task<NormalizedOffer> NormalizeAsync(
        OfferInput input,
        CancellationToken cancellationToken)
    {
        var titleAr = Required(input.TitleAr, 200, "Arabic title");
        var titleEn = Required(input.TitleEn, 200, "English title");
        var descriptionAr = Optional(input.DescriptionAr, 1000, "Arabic description");
        var descriptionEn = Optional(input.DescriptionEn, 1000, "English description");
        var startsAt = (input.StartsAtUtc ?? timeProvider.GetUtcNow()).ToUniversalTime();
        var endsAt = input.EndsAtUtc?.ToUniversalTime();
        if (endsAt is not null && endsAt <= startsAt)
            throw new StorefrontException(400, "The offer end must be after its start.");
        var items = input.Items ?? [];
        if (items.Count is < 1 or > 100)
            throw new StorefrontException(400, "An offer needs between 1 and 100 items.");
        if (items.Select(item => item.ProductId).Distinct().Count() != items.Count)
            throw new StorefrontException(400, "An offer cannot contain the same item twice.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var ids = items.Select(item => item.ProductId).ToArray();
        var products = await db.WishlistProducts.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, cancellationToken);
        var stockItems = await db.OfferStockItems.AsNoTracking().Where(s => ids.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);
        var assemblies = await db.OfferAssemblies.AsNoTracking().Where(a => ids.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);

        var resolvedTargets = new List<(Guid TargetId, string Kind, decimal BasePrice)>(items.Count);
        foreach (var item in items)
        {
            var requestedKind = string.IsNullOrWhiteSpace(item.ItemKind) ? null : item.ItemKind.Trim();
            if (requestedKind is not null && !OfferItemKind.All.Contains(requestedKind))
                throw new StorefrontException(400, "Offer item kind is invalid.");

            if (requestedKind == OfferItemKind.Assembly || (requestedKind is null && assemblies.ContainsKey(item.ProductId)))
            {
                if (!assemblies.TryGetValue(item.ProductId, out var build))
                    throw new StorefrontException(400, "An offer item references a ready build that does not exist.");
                resolvedTargets.Add((item.ProductId, OfferItemKind.Assembly, build.SalePrice));
            }
            else if (requestedKind == OfferItemKind.StockItem || (requestedKind is null && stockItems.ContainsKey(item.ProductId)))
            {
                if (!stockItems.TryGetValue(item.ProductId, out var stock))
                    throw new StorefrontException(400, "An offer item references a stock item that does not exist.");
                resolvedTargets.Add((item.ProductId, OfferItemKind.StockItem, stock.Price + (stock.AloneExtra ?? 0m)));
            }
            else
            {
                if (!products.TryGetValue(item.ProductId, out var product))
                    throw new StorefrontException(400, "An offer item references a product that does not exist.");
                resolvedTargets.Add((item.ProductId, OfferItemKind.Product, product.BasePrice));
            }
        }

        var costContext = await LoadOfferCostContextAsync(
            db,
            resolvedTargets.Select(t => new OfferItem { ProductId = t.TargetId, ItemKind = t.Kind }),
            cancellationToken);

        var normalizedItems = new List<NormalizedOfferItem>();
        var sort = 0;
        for (var i = 0; i < items.Count; i++)
        {
            var item = items[i];
            var (targetId, resolvedKind, basePrice) = resolvedTargets[i];

            var discountType = string.IsNullOrWhiteSpace(item.DiscountType) ? OfferDiscountType.FixedPrice : item.DiscountType.Trim();
            if (!OfferDiscountType.All.Contains(discountType))
                throw new StorefrontException(400, "Offer discount type is invalid.");

            decimal offerPrice;
            decimal discountValue;
            if (discountType == OfferDiscountType.Percent)
            {
                var pct = item.DiscountValue ?? 0m;
                if (pct <= 0m || pct >= 100m)
                    throw new StorefrontException(400, "Discount percentage must be between 0 and 100.");
                discountValue = Math.Round(pct, 2);
                offerPrice = Math.Round(basePrice * (1m - discountValue / 100m), 2);
            }
            else if (discountType == OfferDiscountType.FixedAmount)
            {
                var off = item.DiscountValue ?? 0m;
                if (off <= 0m || off >= basePrice)
                    throw new StorefrontException(400, "Fixed discount amount must be positive and less than the item price.");
                discountValue = Math.Round(off, 2);
                offerPrice = Math.Round(basePrice - discountValue, 2);
            }
            else
            {
                offerPrice = Math.Round(item.OfferPrice, 2);
                discountValue = Math.Round(Math.Max(0m, basePrice - offerPrice), 2);
            }

            if (offerPrice <= 0 || offerPrice >= basePrice)
                throw new StorefrontException(400, "The offer price must be positive and below the item base price.");

            var minCost = costContext.MinCostFor(resolvedKind, targetId);
            if (OfferPriceFloor.IsBelowCost(offerPrice, minCost))
                throw new StorefrontException(400, $"Offer price ({offerPrice:0.##}) cannot be below the minimum acquisition cost ({minCost:0.##}).");

            normalizedItems.Add(new NormalizedOfferItem(targetId, resolvedKind, discountType, discountValue, offerPrice, sort++));
        }

        return new NormalizedOffer(
            titleAr, titleEn, descriptionAr, descriptionEn, startsAt, endsAt,
            Math.Clamp(input.Priority, -1000, 1000), normalizedItems);
    }

    private static async Task<OfferCostContext> LoadOfferCostContextAsync(
        StorefrontDbContext db,
        IEnumerable<OfferItem> items,
        CancellationToken cancellationToken)
    {
        var list = items.ToList();
        if (list.Count == 0) return OfferCostContext.Empty;

        var stockIds = list.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).Distinct().ToHashSet();
        var productIds = list.Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).Distinct().ToArray();
        var assemblyIds = list.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).Distinct().ToArray();

        var assemblies = assemblyIds.Length == 0
            ? new Dictionary<Guid, OfferAssemblyReference>()
            : await db.OfferAssemblies.AsNoTracking().Where(a => assemblyIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);

        var assemblyUnits = assemblyIds.Length == 0
            ? []
            : await db.OfferAssemblyUnits.AsNoTracking().Where(au => assemblyIds.Contains(au.AssemblyId)).ToListAsync(cancellationToken);

        var plannedStockIdsByAssembly = new Dictionary<Guid, List<Guid>>();
        foreach (var assembly in assemblies.Values.Where(a => a.StockMode == "DisplayOnly"))
        {
            var partStockIds = PlannedStockIds(assembly.PlannedPartsJson);
            plannedStockIdsByAssembly[assembly.Id] = partStockIds;
            foreach (var sid in partStockIds) stockIds.Add(sid);
        }

        var productStockIds = productIds.Length == 0
            ? new Dictionary<Guid, List<Guid>>()
            : (await db.OfferStockItems.AsNoTracking()
                .Where(s => s.ProductId != null && productIds.Contains(s.ProductId.Value))
                .Select(s => new { ProductId = s.ProductId!.Value, s.Id })
                .ToListAsync(cancellationToken))
                .GroupBy(x => x.ProductId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Id).ToList());
        foreach (var sid in productStockIds.Values.SelectMany(x => x)) stockIds.Add(sid);

        var reservedUnitIds = assemblyUnits.Select(au => au.UnitId).Distinct().ToArray();
        var stockIdArray = stockIds.ToArray();
        var units = (stockIdArray.Length == 0 && productIds.Length == 0 && reservedUnitIds.Length == 0)
            ? []
            : await db.OfferInventoryUnits.AsNoTracking()
                .Where(u => (u.Status == "Available" && (stockIdArray.Contains(u.StockItemId) || (u.ProductId != null && productIds.Contains(u.ProductId.Value))))
                    || reservedUnitIds.Contains(u.Id))
                .ToListAsync(cancellationToken);

        var minCostByStock = units.Where(u => u.Status == "Available")
            .GroupBy(u => u.StockItemId)
            .ToDictionary(g => g.Key, g => g.Min(u => u.AcquisitionCost));

        var minCostByProduct = new Dictionary<Guid, decimal>();
        foreach (var pid in productIds)
        {
            var directCosts = units.Where(u => u.Status == "Available" && u.ProductId == pid).Select(u => u.AcquisitionCost);
            var viaStockCosts = productStockIds.TryGetValue(pid, out var sids)
                ? sids.Where(minCostByStock.ContainsKey).Select(sid => minCostByStock[sid])
                : [];
            var allCosts = directCosts.Concat(viaStockCosts).ToList();
            if (allCosts.Count > 0) minCostByProduct[pid] = allCosts.Min();
        }

        var unitCostById = units.ToDictionary(u => u.Id, u => u.AcquisitionCost);
        var minCostByAssembly = new Dictionary<Guid, decimal>();
        foreach (var (aid, assembly) in assemblies)
        {
            if (assembly.StockMode == "DisplayOnly")
            {
                if (plannedStockIdsByAssembly.TryGetValue(aid, out var sids) && sids.Count > 0)
                {
                    var sum = 0m;
                    var hasAnyCost = false;
                    foreach (var sid in sids)
                    {
                        if (minCostByStock.TryGetValue(sid, out var partCost))
                        {
                            sum += partCost;
                            hasAnyCost = true;
                        }
                    }
                    if (hasAnyCost) minCostByAssembly[aid] = decimal.Round(sum, 2);
                }
            }
            else
            {
                var linked = assemblyUnits.Where(au => au.AssemblyId == aid).ToList();
                if (linked.Count > 0)
                {
                    var sum = linked.Sum(au => unitCostById.GetValueOrDefault(au.UnitId));
                    minCostByAssembly[aid] = decimal.Round(sum, 2);
                }
            }
        }

        return new OfferCostContext(minCostByStock, minCostByProduct, minCostByAssembly);
    }

    private static List<Guid> PlannedStockIds(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];
            var result = new List<Guid>();
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if ((el.TryGetProperty("stockItemId", out var prop) || el.TryGetProperty("StockItemId", out prop))
                    && prop.ValueKind == JsonValueKind.String
                    && Guid.TryParse(prop.GetString(), out var guid))
                {
                    result.Add(guid);
                }
            }
            return result;
        }
        catch { return []; }
    }

    private sealed record OfferCostContext(
        IReadOnlyDictionary<Guid, decimal> StockItems,
        IReadOnlyDictionary<Guid, decimal> Products,
        IReadOnlyDictionary<Guid, decimal> Assemblies)
    {
        public static readonly OfferCostContext Empty = new(
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>());

        public decimal? MinCostFor(string itemKind, Guid targetId) => itemKind switch
        {
            OfferItemKind.StockItem => StockItems.TryGetValue(targetId, out var c) ? c : null,
            OfferItemKind.Assembly => Assemblies.TryGetValue(targetId, out var c) ? c : null,
            _ => Products.TryGetValue(targetId, out var c) ? c : null
        };
    }

    private static string Required(string? value, int max, string field)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new StorefrontException(400, $"{field} is required.");
        var text = value.Trim().Normalize(System.Text.NormalizationForm.FormC);
        if (text.Length > max)
            throw new StorefrontException(400, $"{field} is too long.");
        if (text.Contains('<') || text.Contains('>'))
            throw new StorefrontException(400, $"{field} must be plain text.");
        return text;
    }

    private static string? Optional(string? value, int max, string field)
    {
        if (string.IsNullOrWhiteSpace(value))
            return null;
        var text = value.Trim().Normalize(System.Text.NormalizationForm.FormC);
        if (text.Length > max)
            throw new StorefrontException(400, $"{field} is too long.");
        if (text.Contains('<') || text.Contains('>'))
            throw new StorefrontException(400, $"{field} must be plain text.");
        return text;
    }

    private sealed record NormalizedOffer(
        string TitleAr,
        string TitleEn,
        string? DescriptionAr,
        string? DescriptionEn,
        DateTimeOffset StartsAtUtc,
        DateTimeOffset? EndsAtUtc,
        int Priority,
        IReadOnlyList<NormalizedOfferItem> Items);

    private sealed record NormalizedOfferItem(
        Guid ProductId,
        string ItemKind,
        string DiscountType,
        decimal DiscountValue,
        decimal OfferPrice,
        int SortOrder);
}
