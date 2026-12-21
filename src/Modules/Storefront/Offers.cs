using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Auditing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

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
    public bool BelowCostApproved { get; set; }
    public Guid? BelowCostApprovedByUserAccountId { get; set; }
    public DateTimeOffset? BelowCostApprovedAtUtc { get; set; }
    public string? BelowCostApprovalReason { get; set; }
    public DateTimeOffset? BelowCostScopeEndsAtUtc { get; set; }
    public string? BelowCostScopeHash { get; set; }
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
    public bool AllowBelowCost { get; set; }
    public decimal? ApprovedMinOfferPrice { get; set; }
    public decimal? ApprovedUnitCostSnapshot { get; set; }
    public decimal? ApprovedLossPerUnitSnapshot { get; set; }
    public int? ApprovedAvailableUnitsSnapshot { get; set; }
    public string? ApprovedUnitIdsJson { get; set; }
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
    IReadOnlyList<OfferItemView> Items,
    bool BelowCostApproved = false,
    Guid? BelowCostApprovedByUserAccountId = null,
    DateTimeOffset? BelowCostApprovedAtUtc = null,
    string? BelowCostApprovalReason = null,
    DateTimeOffset? BelowCostScopeEndsAtUtc = null);

public sealed record OfferBelowCostItemImpactView(
    Guid TargetId,
    string ItemKind,
    string TargetCode,
    string TargetName,
    decimal BasePrice,
    decimal OfferPrice,
    decimal MinUnitCost,
    decimal MaxUnitCost,
    int AvailableUnits,
    int AffectedUnitsCount,
    decimal MinLossPerUnit,
    decimal MaxLossPerUnit,
    decimal MaxTotalExposure,
    int PartnerFinancedUnitsCount);

public sealed record OfferBelowCostImpactView(
    Guid OfferId,
    long RowVersion,
    string Status,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    bool HasBoundedWindow,
    bool AlreadyApproved,
    string ScopeHash,
    IReadOnlyList<OfferBelowCostItemImpactView> Items,
    int TotalAffectedUnits,
    decimal TotalMaxExposure,
    bool HasPartnerFinancedUnits);

public sealed record OfferBelowCostApprovalRequest(
    string? Reason,
    long RowVersion,
    string? ScopeHash);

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
    IReadOnlyList<OfferItemInput>? Items,
    bool AllowBelowCostDraft = false);

public sealed record OfferUpdateRequest(
    string? TitleAr,
    string? TitleEn,
    string? DescriptionAr,
    string? DescriptionEn,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    int Priority,
    IReadOnlyList<OfferItemInput>? Items,
    long RowVersion,
    bool AllowBelowCostDraft = false);

public sealed record ActiveOfferMatch(
    Guid OfferId,
    string TitleAr,
    string TitleEn,
    decimal OfferPrice,
    DateTimeOffset? EndsAtUtc,
    bool AllowBelowCost = false,
    IReadOnlySet<Guid>? ApprovedUnitIds = null,
    IReadOnlyDictionary<Guid, decimal>? ApprovedUnitMaxCosts = null);

public sealed record OfferItemBelowCostScope(
    Guid TargetId,
    string ItemKind,
    bool AllowBelowCost,
    decimal? ApprovedMinOfferPrice,
    IReadOnlyDictionary<Guid, decimal> ApprovedUnitMaxCosts);

public sealed record OfferBelowCostScope(
    Guid OfferId,
    string Status,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    bool BelowCostApproved,
    DateTimeOffset? BelowCostScopeEndsAtUtc,
    IReadOnlyList<OfferItemBelowCostScope> Items);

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

    /// <summary>P05-DEC-03: chooses the lowest eligible offer price across direct StockItem and linked Product offers.</summary>
    public ActiveOfferMatch? FindStockItem(Guid stockItemId, Guid? productId)
    {
        ByStockItemId.TryGetValue(stockItemId, out var direct);
        ActiveOfferMatch? byProduct = null;
        if (productId is Guid pid) ByProductId.TryGetValue(pid, out byProduct);
        if (direct is null) return byProduct;
        if (byProduct is null) return direct;
        return byProduct.OfferPrice < direct.OfferPrice ? byProduct : direct;
    }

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
                table.HasCheckConstraint("ck_offers_below_cost_approval",
                    "(NOT below_cost_approved AND below_cost_approved_by_user_account_id IS NULL AND below_cost_approved_at_utc IS NULL AND below_cost_approval_reason IS NULL AND below_cost_scope_ends_at_utc IS NULL AND below_cost_scope_hash IS NULL) OR " +
                    "(below_cost_approved AND below_cost_approved_by_user_account_id IS NOT NULL AND below_cost_approved_at_utc IS NOT NULL AND below_cost_approval_reason IS NOT NULL AND below_cost_scope_ends_at_utc IS NOT NULL AND below_cost_scope_hash IS NOT NULL)");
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
            entity.Property(offer => offer.BelowCostApproved).HasColumnName("below_cost_approved").HasDefaultValue(false);
            entity.Property(offer => offer.BelowCostApprovedByUserAccountId).HasColumnName("below_cost_approved_by_user_account_id");
            entity.Property(offer => offer.BelowCostApprovedAtUtc).HasColumnName("below_cost_approved_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.BelowCostApprovalReason).HasColumnName("below_cost_approval_reason").HasMaxLength(500);
            entity.Property(offer => offer.BelowCostScopeEndsAtUtc).HasColumnName("below_cost_scope_ends_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(offer => offer.BelowCostScopeHash).HasColumnName("below_cost_scope_hash").HasMaxLength(64);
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
                table.HasCheckConstraint("ck_offer_items_below_cost_scope",
                    "(NOT allow_below_cost AND approved_min_offer_price IS NULL AND approved_unit_ids IS NULL) OR " +
                    "(allow_below_cost AND approved_min_offer_price IS NOT NULL AND approved_min_offer_price > 0)");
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
            entity.Property(item => item.AllowBelowCost).HasColumnName("allow_below_cost").HasDefaultValue(false);
            entity.Property(item => item.ApprovedMinOfferPrice).HasColumnName("approved_min_offer_price").HasPrecision(18, 2);
            entity.Property(item => item.ApprovedUnitCostSnapshot).HasColumnName("approved_unit_cost_snapshot").HasPrecision(18, 2);
            entity.Property(item => item.ApprovedLossPerUnitSnapshot).HasColumnName("approved_loss_per_unit_snapshot").HasPrecision(18, 2);
            entity.Property(item => item.ApprovedAvailableUnitsSnapshot).HasColumnName("approved_available_units_snapshot");
            entity.Property(item => item.ApprovedUnitIdsJson).HasColumnName("approved_unit_ids").HasColumnType("jsonb");
            entity.HasIndex(item => new { item.OfferId, item.ProductId }).IsUnique()
                .HasDatabaseName("ux_offer_items_offer_product");
        });
    }
}

public sealed class OfferService(
    IDbContextFactory<StorefrontDbContext> contextFactory,
    TimeProvider timeProvider,
    ISecurityAuditTransactionWriter? auditWriter = null)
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
                            (offer.EndsAtUtc == null || offer.EndsAtUtc > now))
            .OrderByDescending(offer => offer.Priority)
            .ThenByDescending(offer => offer.StartsAtUtc)
            .ThenBy(offer => offer.Id)
            .ToListAsync(cancellationToken);
        var views = new List<PublicOfferView>();
        var costContext = await LoadOfferCostContextAsync(db, offers.SelectMany(o => o.Items), lockUnitsForShare: false, cancellationToken);
        var visibilityContext = await LoadOfferVisibilityContextAsync(db, offers.SelectMany(o => o.Items), now, cancellationToken);
        foreach (var offer in offers)
        {
            var items = await MapItemsAsync(db, offer.Items, cancellationToken, costContext, visibilityContext, offer, now);
            if (items.Count > 0)
                views.Add(new PublicOfferView(
                    offer.Id, offer.TitleAr, offer.TitleEn, offer.DescriptionAr, offer.DescriptionEn,
                    offer.StartsAtUtc, offer.EndsAtUtc, items));
        }
        return views;
    }

    /// <summary>
    /// Fast lookup map of active published offer prices keyed by target ID and public code.
    /// P05-DEC-03: picks the lowest eligible offer price for the customer across all active offers (Priority/StartsAt/Id break ties).
    /// </summary>
    public async Task<ActiveOfferMap> GetActiveOfferMapAsync(
        CancellationToken cancellationToken = default,
        bool includeUnlistedInStorefront = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var offers = await db.Offers.AsNoTracking()
            .Include(offer => offer.Items)
            .Where(offer => offer.Status == OfferStatus.Published &&
                            offer.StartsAtUtc <= now &&
                            (offer.EndsAtUtc == null || offer.EndsAtUtc > now))
            .OrderByDescending(offer => offer.Priority)
            .ThenByDescending(offer => offer.StartsAtUtc)
            .ThenBy(offer => offer.Id)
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

        var allStockIds = stockIds.Concat(productStockItems.Values.SelectMany(list => list.Select(s => s.Id))).Distinct().ToArray();
        var withBoardExtras = allStockIds.Length == 0
            ? new Dictionary<Guid, decimal?>()
            : (await db.Database.SqlQuery<StockWithBoardExtraRow>(
                    $"SELECT id AS \"Id\", with_board_extra AS \"WithBoardExtra\" FROM stock_items WHERE id = ANY({allStockIds})")
                .ToListAsync(cancellationToken))
                .ToDictionary(r => r.Id, r => r.WithBoardExtra);

        var costTargets = offers.SelectMany(o => o.Items)
            .Concat(productStockItems.Values.SelectMany(list => list.Select(s => new OfferItem { ProductId = s.Id, ItemKind = OfferItemKind.StockItem })))
            .ToList();
        var costContext = await LoadOfferCostContextAsync(db, costTargets, lockUnitsForShare: false, cancellationToken);
        var visibilityContext = await LoadOfferVisibilityContextAsync(db, costTargets, now, cancellationToken);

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
                    if (stock.IsHidden || (!includeUnlistedInStorefront && !visibilityContext.IsStockVisible(stock.Id))) continue;
                    var maxShown = MaxShownPrice(stock, withBoardExtras.GetValueOrDefault(stock.Id));
                    var (allowBelow, approvedUnits, approvedUnitMaxCosts) = ResolveActiveBelowCostScope(offer, item, now, costContext, OfferItemKind.StockItem, stock.Id);
                    if (item.AllowBelowCost && !allowBelow) continue;
                    var effective = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(OfferItemKind.StockItem, stock.Id), maxShown, allowBelow);
                    if (effective is null) continue;
                    var match = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effective.Value, offer.EndsAtUtc, allowBelow, approvedUnits, approvedUnitMaxCosts);
                    PreferLowerPrice(byStockId, item.ProductId, match);
                    PreferLowerPrice(byStockCode, stock.Code, match);
                }
                else if (item.ItemKind == OfferItemKind.Assembly)
                {
                    if (!assembliesById.TryGetValue(item.ProductId, out var build)) continue;
                    if (build.Status != "Published" || (!includeUnlistedInStorefront && !visibilityContext.IsAssemblyVisible(build.Id))) continue;
                    var (allowBelow, approvedUnits, approvedUnitMaxCosts) = ResolveActiveBelowCostScope(offer, item, now, costContext, OfferItemKind.Assembly, build.Id);
                    if (item.AllowBelowCost && !allowBelow) continue;
                    var effective = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(OfferItemKind.Assembly, item.ProductId), build.SalePrice, allowBelow);
                    if (effective is null) continue;
                    var match = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effective.Value, offer.EndsAtUtc, allowBelow, approvedUnits, approvedUnitMaxCosts);
                    PreferLowerPrice(byAssemblyId, item.ProductId, match);
                    PreferLowerPrice(byAssemblyCode, build.Code, match);
                }
                else
                {
                    if (!productsById.TryGetValue(item.ProductId, out var product) || product.Status != "Published") continue;
                    var (allowBelowProd, approvedUnitsProd, approvedUnitMaxCostsProd) = ResolveActiveBelowCostScope(offer, item, now, costContext, OfferItemKind.Product, item.ProductId);
                    if (!item.AllowBelowCost || allowBelowProd)
                    {
                        var effectiveProd = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(OfferItemKind.Product, item.ProductId), product.BasePrice, allowBelowProd);
                        if (effectiveProd is not null)
                            PreferLowerPrice(byProductId, item.ProductId, new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effectiveProd.Value, offer.EndsAtUtc, allowBelowProd, approvedUnitsProd, approvedUnitMaxCostsProd));
                    }
                    if (productStockItems.TryGetValue(item.ProductId, out var stockList))
                    {
                        foreach (var stock in stockList)
                        {
                            if (stock.IsHidden || (!includeUnlistedInStorefront && !visibilityContext.IsStockVisible(stock.Id))) continue;
                            var maxShown = MaxShownPrice(stock, withBoardExtras.GetValueOrDefault(stock.Id));
                            var (allowBelowStock, approvedUnitsStock, approvedUnitMaxCostsStock) = ResolveActiveBelowCostScope(offer, item, now, costContext, OfferItemKind.StockItem, stock.Id);
                            if (item.AllowBelowCost && !allowBelowStock) continue;
                            var effectiveStock = OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, costContext.MinCostFor(OfferItemKind.StockItem, stock.Id), maxShown, allowBelowStock);
                            if (effectiveStock is null) continue;
                            var stockMatch = new ActiveOfferMatch(offer.Id, offer.TitleAr, offer.TitleEn, effectiveStock.Value, offer.EndsAtUtc, allowBelowStock, approvedUnitsStock, approvedUnitMaxCostsStock);
                            PreferLowerPrice(byStockId, stock.Id, stockMatch);
                            PreferLowerPrice(byStockCode, stock.Code, stockMatch);
                        }
                    }
                }
            }
        }

        return new ActiveOfferMap(byStockId, byStockCode, byProductId, byAssemblyId, byAssemblyCode);
    }

    private static decimal MaxShownPrice(OfferStockItemReference stock, decimal? withBoardExtra) =>
        Math.Max(stock.Price, Math.Max(stock.Price + (withBoardExtra ?? 0m), stock.Price + (stock.AloneExtra ?? 0m)));

    private static void PreferLowerPrice<TKey>(Dictionary<TKey, ActiveOfferMatch> map, TKey key, ActiveOfferMatch candidate)
        where TKey : notnull
    {
        if (!map.TryGetValue(key, out var existing) || candidate.OfferPrice < existing.OfferPrice)
            map[key] = candidate;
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

    public async Task<IReadOnlyDictionary<Guid, OfferBelowCostScope>> GetBelowCostScopesAsync(
        IReadOnlyCollection<Guid> offerIds,
        CancellationToken cancellationToken = default)
    {
        var ids = offerIds.Where(id => id != Guid.Empty).Distinct().ToArray();
        if (ids.Length == 0)
            return new Dictionary<Guid, OfferBelowCostScope>();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offers = await db.Offers.AsNoTracking()
            .Include(o => o.Items)
            .Where(o => ids.Contains(o.Id))
            .ToListAsync(cancellationToken);

        var result = new Dictionary<Guid, OfferBelowCostScope>(offers.Count);
        foreach (var offer in offers)
        {
            var items = offer.Items.Select(item =>
            {
                var parsed = ParseApprovedUnits(item.ApprovedUnitIdsJson, item.ApprovedUnitCostSnapshot);
                var unitMaxCosts = parsed is null
                    ? new Dictionary<Guid, decimal>()
                    : parsed.ToDictionary(kv => kv.Key, kv => kv.Value.AcquisitionCost);
                return new OfferItemBelowCostScope(
                    item.ProductId,
                    item.ItemKind,
                    item.AllowBelowCost,
                    item.ApprovedMinOfferPrice,
                    unitMaxCosts);
            }).ToList();

            result[offer.Id] = new OfferBelowCostScope(
                offer.Id,
                offer.Status,
                offer.StartsAtUtc,
                offer.EndsAtUtc,
                offer.BelowCostApproved,
                offer.BelowCostScopeEndsAtUtc,
                items);
        }
        return result;
    }

    public async Task<OfferView> CreateAsync(
        OfferInput input,
        CancellationToken cancellationToken = default)
    {
        var normalized = await NormalizeAsync(input, allowBelowCostDraft: input.AllowBelowCostDraft, cancellationToken);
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
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offer = await db.Offers.Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Offer was not found.");
        if (offer.Status == OfferStatus.Cancelled)
            throw new StorefrontException(409, "A cancelled offer cannot be edited.");
        if (offer.RowVersion != request.RowVersion)
            throw new StorefrontException(409, "The offer was changed by another user.");
        if (offer.Status == OfferStatus.Published && request.AllowBelowCostDraft)
            throw new StorefrontException(409, "Unpublish the offer before editing below-cost items; below-cost offers require fresh owner approval.");

        var normalized = await NormalizeAsync(new OfferInput(
            request.TitleAr, request.TitleEn, request.DescriptionAr, request.DescriptionEn,
            request.StartsAtUtc, request.EndsAtUtc, request.Priority, request.Items, request.AllowBelowCostDraft),
            allowBelowCostDraft: request.AllowBelowCostDraft, cancellationToken);

        var replacementItems = normalized.Items.Select(item => new OfferItem
        {
            Id = Guid.CreateVersion7(),
            OfferId = offer.Id,
            ProductId = item.ProductId,
            ItemKind = item.ItemKind,
            DiscountType = item.DiscountType,
            DiscountValue = item.DiscountValue,
            OfferPrice = item.OfferPrice,
            SortOrder = item.SortOrder
        }).ToList();

        // P05-DEC-03: Any edit invalidates any prior below-cost approval so scope never drifts silently.
        ClearBelowCostApproval(offer);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        if (offer.Status == OfferStatus.Published)
            await EnsurePublishableTargetsAsync(db, offer, replacementItems, now, lockUnitsForShare: false, cancellationToken);

        offer.TitleAr = normalized.TitleAr;
        offer.TitleEn = normalized.TitleEn;
        offer.DescriptionAr = normalized.DescriptionAr;
        offer.DescriptionEn = normalized.DescriptionEn;
        offer.StartsAtUtc = normalized.StartsAtUtc;
        offer.EndsAtUtc = normalized.EndsAtUtc;
        offer.Priority = normalized.Priority;
        offer.UpdatedAtUtc = now;
        offer.RowVersion++;
        db.OfferItems.RemoveRange(offer.Items);
        offer.Items.Clear();
        foreach (var item in replacementItems)
            offer.Items.Add(item);
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { throw new StorefrontException(409, "The offer was changed by another user."); }
        return await MapAsync(db, offer, cancellationToken);
    }

    public async Task<OfferView> SetPublishedAsync(
        Guid id,
        bool published,
        long rowVersion,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM offers WHERE id = {id} FOR UPDATE", cancellationToken);
            var offer = await db.Offers.Include(item => item.Items)
                .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new StorefrontException(404, "Offer was not found.");
            if (offer.Status == OfferStatus.Cancelled)
                throw new StorefrontException(409, "A cancelled offer cannot be published.");
            if (offer.RowVersion != rowVersion)
                throw new StorefrontException(409, "The offer was changed by another user.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (published)
                await EnsurePublishableTargetsAsync(db, offer, offer.Items, now, lockUnitsForShare: true, cancellationToken);
            offer.Status = published ? OfferStatus.Published : OfferStatus.Draft;
            offer.UpdatedAtUtc = now;
            offer.RowVersion++;
            try { await db.SaveChangesAsync(cancellationToken); }
            catch (DbUpdateConcurrencyException) { throw new StorefrontException(409, "The offer was changed by another user."); }
            await transaction.CommitAsync(cancellationToken);
            return await MapAsync(db, offer, cancellationToken);
        }
        catch
        {
            await transaction.RollbackAsync(CancellationToken.None);
            throw;
        }
    }

    /// <summary>
    /// Owner-only financial impact preview for a promotional offer containing below-cost items (P05-DEC-03).
    /// Exposes unit costs and worst-case EGP loss strictly behind Sales.ApproveBelowCostOffer + Inventory.ViewCosts.
    /// </summary>
    public async Task<OfferBelowCostImpactView> PreviewBelowCostImpactAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var offer = await db.Offers.AsNoTracking().Include(o => o.Items)
            .SingleOrDefaultAsync(o => o.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Offer was not found.");
        var costContext = await LoadOfferCostContextAsync(db, offer.Items, lockUnitsForShare: false, cancellationToken);
        var (impact, _) = await BuildBelowCostImpactAsync(db, offer, offer.Items, costContext, cancellationToken);
        return impact;
    }

    /// <summary>
    /// Owner-only Step-Up approval of a bounded below-cost promotional offer (P05-DEC-03 / P05-QA-01).
    /// Requires a matching preview scopeHash bound to draft version, units, costs, partner financing, and exposure,
    /// and freezes the approved offer price, time window, snapshot scope hash, and per-unit cost/partner snapshots.
    /// </summary>
    public async Task<OfferView> ApproveBelowCostAsync(
        Guid id,
        OfferBelowCostApprovalRequest request,
        Guid actorUserAccountId,
        CancellationToken cancellationToken = default)
    {
        var reason = Required(request.Reason, 500, "Below-cost approval reason");
        if (reason.Length < 5)
            throw new StorefrontException(400, "Below-cost approval reason must be at least 5 characters.");
        if (string.IsNullOrWhiteSpace(request.ScopeHash))
        {
            throw new StorefrontException(
                400,
                "A below-cost impact preview scope hash is required before approving.",
                extensions: new Dictionary<string, object?> { ["code"] = "BELOW_COST_PREVIEW_REQUIRED" });
        }

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM offers WHERE id = {id} FOR UPDATE", cancellationToken);
            var offer = await db.Offers.Include(o => o.Items)
                .SingleOrDefaultAsync(o => o.Id == id, cancellationToken)
                ?? throw new StorefrontException(404, "Offer was not found.");
            if (offer.Status == OfferStatus.Cancelled)
                throw new StorefrontException(409, "A cancelled offer cannot be approved for below-cost pricing.");
            if (offer.Status != OfferStatus.Draft)
                throw new StorefrontException(409, "Only a draft offer can be approved for below-cost pricing.");
            if (offer.RowVersion != request.RowVersion)
                throw new StorefrontException(409, "The offer was changed by another user.");
            if (offer.EndsAtUtc is null)
                throw new StorefrontException(400, "A below-cost promotional offer must have an end date.");

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (offer.EndsAtUtc <= now)
                throw new StorefrontException(400, "The offer end must be in the future.");

            var costContext = await LoadOfferCostContextAsync(db, offer.Items, lockUnitsForShare: true, cancellationToken);
            var (impact, snapshotHash) = await BuildBelowCostImpactAsync(db, offer, offer.Items, costContext, cancellationToken);
            if (impact.Items.Count == 0)
                throw new StorefrontException(400, "This offer has no below-cost items to approve.");
            if (!string.Equals(request.ScopeHash.Trim(), impact.ScopeHash, StringComparison.Ordinal))
            {
                throw new StorefrontException(
                    409,
                    "The offer or its unit costs changed since you previewed the impact. Reload the preview and approve again.",
                    extensions: new Dictionary<string, object?> { ["code"] = "BELOW_COST_SCOPE_CHANGED" });
            }

            var impactByKey = impact.Items.ToDictionary(x => (x.ItemKind, x.TargetId));
            foreach (var item in offer.Items)
            {
                if (impactByKey.TryGetValue((item.ItemKind, item.ProductId), out var itemImpact))
                {
                    var coveredUnits = costContext.UnitsFor(item.ItemKind, item.ProductId)
                        .GroupBy(u => u.Id)
                        .Select(g => g.First())
                        .OrderBy(u => u.Id)
                        .Select(u => new ApprovedBelowCostUnitSnapshot(u.Id, u.AcquisitionCost, u.PartnerId))
                        .ToList();
                    item.AllowBelowCost = true;
                    item.ApprovedMinOfferPrice = item.OfferPrice;
                    item.ApprovedUnitCostSnapshot = itemImpact.MaxUnitCost;
                    item.ApprovedLossPerUnitSnapshot = itemImpact.MaxLossPerUnit;
                    item.ApprovedAvailableUnitsSnapshot = itemImpact.AvailableUnits;
                    item.ApprovedUnitIdsJson = JsonSerializer.Serialize(coveredUnits, SnapshotJsonOptions);
                }
                else
                {
                    item.AllowBelowCost = false;
                    item.ApprovedMinOfferPrice = null;
                    item.ApprovedUnitCostSnapshot = null;
                    item.ApprovedLossPerUnitSnapshot = null;
                    item.ApprovedAvailableUnitsSnapshot = null;
                    item.ApprovedUnitIdsJson = null;
                }
            }

            offer.BelowCostApproved = true;
            offer.BelowCostApprovedByUserAccountId = actorUserAccountId;
            offer.BelowCostApprovedAtUtc = now;
            offer.BelowCostApprovalReason = reason;
            offer.BelowCostScopeEndsAtUtc = offer.EndsAtUtc;
            offer.BelowCostScopeHash = snapshotHash;
            offer.UpdatedAtUtc = now;
            offer.RowVersion++;

            try { await db.SaveChangesAsync(cancellationToken); }
            catch (DbUpdateConcurrencyException) { throw new StorefrontException(409, "The offer was changed by another user."); }

            if (auditWriter is not null)
            {
                await auditWriter.WriteAsync(
                    new SecurityAuditEntry(
                        "Offer.BelowCostApproved",
                        "Succeeded",
                        "User",
                        ActorUserAccountId: actorUserAccountId,
                        SafeMetadata: JsonSerializer.Serialize(new
                        {
                            offerId = offer.Id.ToString(),
                            reason,
                            belowCostItems = impact.Items.Count,
                            count = impact.TotalAffectedUnits,
                            maxExposure = impact.TotalMaxExposure.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture),
                            to = offer.EndsAtUtc.Value.ToString("O")
                        })),
                    db.Database.GetDbConnection(),
                    transaction.GetDbTransaction(),
                    cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
            return await MapAsync(db, offer, cancellationToken);
        }
        catch
        {
            await transaction.RollbackAsync(CancellationToken.None);
            throw;
        }
    }

    private static void ClearBelowCostApproval(Offer offer)
    {
        offer.BelowCostApproved = false;
        offer.BelowCostApprovedByUserAccountId = null;
        offer.BelowCostApprovedAtUtc = null;
        offer.BelowCostApprovalReason = null;
        offer.BelowCostScopeEndsAtUtc = null;
        offer.BelowCostScopeHash = null;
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
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { throw new StorefrontException(409, "The offer was changed by another user."); }
        return await MapAsync(db, offer, cancellationToken);
    }

    private static async Task EnsurePublishableTargetsAsync(
        StorefrontDbContext db,
        Offer offer,
        IEnumerable<OfferItem> items,
        DateTimeOffset now,
        bool lockUnitsForShare,
        CancellationToken cancellationToken)
    {
        var list = items.ToList();
        var productIds = list.Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).ToArray();
        if (productIds.Length > 0)
        {
            var publishedProducts = await db.WishlistProducts.AsNoTracking()
                .Where(p => productIds.Contains(p.Id) && p.Status == "Published")
                .Select(p => p.Id)
                .ToListAsync(cancellationToken);
            if (productIds.Any(pid => !publishedProducts.Contains(pid)))
                throw new StorefrontException(400, "Every offer item must reference a published product.");
        }
        var stockIds = list.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).ToArray();
        if (stockIds.Length > 0)
        {
            var visibleStock = await db.OfferStockItems.AsNoTracking()
                .Where(s => stockIds.Contains(s.Id) && !s.IsHidden)
                .Select(s => s.Id)
                .ToListAsync(cancellationToken);
            if (stockIds.Any(sid => !visibleStock.Contains(sid)))
                throw new StorefrontException(400, "Every stock item in an offer must be visible in the store.");
        }
        var buildIds = list.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).ToArray();
        if (buildIds.Length > 0)
        {
            var publishedBuilds = await db.OfferAssemblies.AsNoTracking()
                .Where(a => buildIds.Contains(a.Id) && a.Status == "Published")
                .Select(a => a.Id)
                .ToListAsync(cancellationToken);
            if (buildIds.Any(bid => !publishedBuilds.Contains(bid)))
                throw new StorefrontException(400, "Every ready build in an offer must be published.");
        }
        var costContext = await LoadOfferCostContextAsync(db, list, lockUnitsForShare, cancellationToken);
        var hasBelowCostItem = list.Any(item => OfferPriceFloor.IsBelowCost(item.OfferPrice, costContext.MaxCostFor(item.ItemKind, item.ProductId)));
        if (!hasBelowCostItem)
            return;

        if (!offer.BelowCostApproved)
        {
            throw new StorefrontException(
                400,
                "This offer includes items priced below cost and requires documented owner below-cost approval before publishing.",
                extensions: new Dictionary<string, object?> { ["code"] = "BELOW_COST_APPROVAL_REQUIRED" });
        }

        if (offer.EndsAtUtc is null)
            throw new StorefrontException(400, "A below-cost promotional offer must have an end date.");
        if (offer.EndsAtUtc <= now)
            throw new StorefrontException(400, "The offer end must be in the future.");

        var (_, snapshotHash) = await BuildBelowCostImpactAsync(db, offer, list, costContext, cancellationToken);
        var scopeMatches = offer.BelowCostScopeEndsAtUtc == offer.EndsAtUtc
            && string.Equals(offer.BelowCostScopeHash, snapshotHash, StringComparison.Ordinal)
            && list.Where(item => OfferPriceFloor.IsBelowCost(item.OfferPrice, costContext.MaxCostFor(item.ItemKind, item.ProductId)))
                .All(item => item.AllowBelowCost
                    && item.ApprovedMinOfferPrice == item.OfferPrice
                    && AllBelowCostUnitsApprovedWithinSnapshot(item, costContext));

        if (!scopeMatches)
        {
            throw new StorefrontException(
                409,
                "The offer's approved below-cost scope, available units, unit costs, or partner financing changed after approval. Reload the below-cost impact preview and approve again before publishing.",
                extensions: new Dictionary<string, object?> { ["code"] = "BELOW_COST_SCOPE_CHANGED" });
        }
    }

    private static bool AllBelowCostUnitsApprovedWithinSnapshot(OfferItem item, OfferCostContext costContext)
    {
        var approved = ParseApprovedUnits(item.ApprovedUnitIdsJson, item.ApprovedUnitCostSnapshot);
        if (approved is null || approved.Count == 0) return false;
        var units = costContext.UnitsFor(item.ItemKind, item.ProductId);
        if (units.Count == 0) return false;

        bool MatchesUnit(OfferUnitCostRow unit) =>
            approved.TryGetValue(unit.Id, out var snap)
            && unit.AcquisitionCost <= snap.AcquisitionCost
            && (!snap.HasExactSnapshot || (unit.AcquisitionCost == snap.AcquisitionCost && unit.PartnerId == snap.PartnerId));

        if (item.ItemKind == OfferItemKind.Assembly)
            return units.All(MatchesUnit);
        return units.Where(u => u.AcquisitionCost > item.OfferPrice).All(MatchesUnit);
    }

    private static (bool AllowBelowCost, IReadOnlySet<Guid>? ApprovedUnitIds, IReadOnlyDictionary<Guid, decimal>? ApprovedUnitMaxCosts) ResolveActiveBelowCostScope(
        Offer offer,
        OfferItem item,
        DateTimeOffset now,
        OfferCostContext costContext,
        string targetKind,
        Guid targetId)
    {
        if (!offer.BelowCostApproved
            || offer.EndsAtUtc is null
            || offer.BelowCostScopeEndsAtUtc != offer.EndsAtUtc
            || offer.EndsAtUtc <= now
            || !item.AllowBelowCost
            || item.ApprovedMinOfferPrice != item.OfferPrice)
        {
            return (false, null, null);
        }

        var approved = ParseApprovedUnits(item.ApprovedUnitIdsJson, item.ApprovedUnitCostSnapshot);
        if (approved is null || approved.Count == 0)
            return (false, null, null);

        var liveUnits = costContext.UnitsFor(targetKind, targetId);
        if (liveUnits.Count == 0)
            return (false, null, null);

        bool IsEligible(OfferUnitCostRow unit) =>
            approved.TryGetValue(unit.Id, out var snap) && unit.AcquisitionCost <= snap.AcquisitionCost;

        if (targetKind == OfferItemKind.Assembly)
        {
            if (!liveUnits.All(IsEligible))
                return (false, null, null);
            var ids = liveUnits.Select(u => u.Id).ToHashSet();
            var maxCosts = liveUnits.GroupBy(u => u.Id).ToDictionary(g => g.Key, g => approved[g.Key].AcquisitionCost);
            return (true, ids, maxCosts);
        }

        // Only units inside the approved snapshot whose live acquisition cost has not increased qualify for below-cost pricing.
        var eligible = liveUnits.Where(IsEligible).GroupBy(u => u.Id).Select(g => g.First()).ToList();
        if (eligible.Count == 0)
            return (false, null, null);

        var eligibleIds = eligible.Select(u => u.Id).ToHashSet();
        var eligibleMaxCosts = eligible.ToDictionary(u => u.Id, u => approved[u.Id].AcquisitionCost);
        return (true, eligibleIds, eligibleMaxCosts);
    }

    private static readonly JsonSerializerOptions SnapshotJsonOptions = new(JsonSerializerDefaults.Web);

    private sealed record ApprovedBelowCostUnitSnapshot(Guid Id, decimal AcquisitionCost, Guid? PartnerId);

    private sealed record ParsedApprovedUnit(Guid Id, decimal AcquisitionCost, Guid? PartnerId, bool HasExactSnapshot);

    private static IReadOnlyDictionary<Guid, ParsedApprovedUnit>? ParseApprovedUnits(string? json, decimal? fallbackMaxCost)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0)
                return null;

            var result = new Dictionary<Guid, ParsedApprovedUnit>();
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (el.ValueKind == JsonValueKind.String && Guid.TryParse(el.GetString(), out var legacyId))
                {
                    result[legacyId] = new ParsedApprovedUnit(legacyId, fallbackMaxCost ?? decimal.MaxValue, null, HasExactSnapshot: false);
                }
                else if (el.ValueKind == JsonValueKind.Object)
                {
                    if (!(el.TryGetProperty("id", out var idProp) || el.TryGetProperty("Id", out idProp))
                        || idProp.ValueKind != JsonValueKind.String
                        || !Guid.TryParse(idProp.GetString(), out var unitId))
                        continue;

                    decimal unitCost;
                    if ((el.TryGetProperty("acquisitionCost", out var costProp) || el.TryGetProperty("AcquisitionCost", out costProp))
                        && costProp.TryGetDecimal(out var parsedCost))
                    {
                        unitCost = parsedCost;
                    }
                    else
                    {
                        unitCost = fallbackMaxCost ?? decimal.MaxValue;
                    }

                    Guid? partnerId = null;
                    if ((el.TryGetProperty("partnerId", out var partnerProp) || el.TryGetProperty("PartnerId", out partnerProp))
                        && partnerProp.ValueKind == JsonValueKind.String
                        && Guid.TryParse(partnerProp.GetString(), out var parsedPartner))
                    {
                        partnerId = parsedPartner;
                    }

                    result[unitId] = new ParsedApprovedUnit(unitId, unitCost, partnerId, HasExactSnapshot: true);
                }
            }
            return result.Count > 0 ? result : null;
        }
        catch { return null; }
    }

    private static string ComputeSnapshotScopeHash(
        Offer offer,
        IEnumerable<OfferItem> items,
        OfferCostContext costContext,
        IReadOnlyList<OfferBelowCostItemImpactView> impactItems)
    {
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        var sb = new StringBuilder();
        sb.Append("v2|")
          .Append(offer.Id.ToString("N")).Append('|')
          .Append(offer.StartsAtUtc.ToUniversalTime().ToString("O")).Append('|')
          .Append(offer.EndsAtUtc?.ToUniversalTime().ToString("O") ?? "NONE").Append('|')
          .Append(offer.Priority.ToString(inv)).Append('|')
          .Append(offer.TitleAr).Append('|')
          .Append(offer.TitleEn);

        foreach (var item in items.OrderBy(i => i.ItemKind, StringComparer.Ordinal).ThenBy(i => i.ProductId))
        {
            sb.Append("|I:").Append(item.ItemKind).Append(':')
              .Append(item.ProductId.ToString("N")).Append(':')
              .Append(item.DiscountType).Append(':')
              .Append(item.DiscountValue.ToString("0.00", inv)).Append(':')
              .Append(item.OfferPrice.ToString("0.00", inv));

            foreach (var unit in costContext.UnitsFor(item.ItemKind, item.ProductId)
                .GroupBy(u => u.Id)
                .Select(g => g.First())
                .OrderBy(u => u.Id))
            {
                sb.Append("|U:").Append(unit.Id.ToString("N")).Append(':')
                  .Append(unit.AcquisitionCost.ToString("0.00", inv)).Append(':')
                  .Append(unit.PartnerId?.ToString("N") ?? "-");
            }
        }

        foreach (var impact in impactItems.OrderBy(i => i.ItemKind, StringComparer.Ordinal).ThenBy(i => i.TargetId))
        {
            sb.Append("|M:").Append(impact.ItemKind).Append(':')
              .Append(impact.TargetId.ToString("N")).Append(':')
              .Append(impact.AvailableUnits.ToString(inv)).Append(':')
              .Append(impact.AffectedUnitsCount.ToString(inv)).Append(':')
              .Append(impact.MinUnitCost.ToString("0.00", inv)).Append(':')
              .Append(impact.MaxUnitCost.ToString("0.00", inv)).Append(':')
              .Append(impact.MinLossPerUnit.ToString("0.00", inv)).Append(':')
              .Append(impact.MaxLossPerUnit.ToString("0.00", inv)).Append(':')
              .Append(impact.MaxTotalExposure.ToString("0.00", inv)).Append(':')
              .Append(impact.PartnerFinancedUnitsCount.ToString(inv));
        }

        sb.Append("|T:")
          .Append(impactItems.Sum(i => i.AffectedUnitsCount).ToString(inv)).Append(':')
          .Append(decimal.Round(impactItems.Sum(i => i.MaxTotalExposure), 2).ToString("0.00", inv)).Append(':')
          .Append(impactItems.Any(i => i.PartnerFinancedUnitsCount > 0) ? '1' : '0');

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(sb.ToString())));
    }

    private static string ComputePreviewScopeHash(string snapshotHash, long rowVersion) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"preview:{snapshotHash}|rv:{rowVersion}")));

    private static async Task<(OfferBelowCostImpactView View, string SnapshotHash)> BuildBelowCostImpactAsync(
        StorefrontDbContext db,
        Offer offer,
        IEnumerable<OfferItem> offerItems,
        OfferCostContext costContext,
        CancellationToken cancellationToken)
    {
        var list = offerItems.OrderBy(i => i.SortOrder).ToList();
        var stockIds = list.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).Distinct().ToArray();
        var assemblyIds = list.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).Distinct().ToArray();
        var productIds = list.Where(i => i.ItemKind == OfferItemKind.Product).Select(i => i.ProductId).Distinct().ToArray();

        var stocks = stockIds.Length == 0
            ? new Dictionary<Guid, OfferStockItemReference>()
            : await db.OfferStockItems.AsNoTracking().Where(s => stockIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);
        var assemblies = assemblyIds.Length == 0
            ? new Dictionary<Guid, OfferAssemblyReference>()
            : await db.OfferAssemblies.AsNoTracking().Where(a => assemblyIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);
        var products = productIds.Length == 0
            ? new Dictionary<Guid, WishlistProductReference>()
            : await db.WishlistProducts.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, cancellationToken);

        var impactItems = new List<OfferBelowCostItemImpactView>();
        foreach (var item in list)
        {
            var maxCost = costContext.MaxCostFor(item.ItemKind, item.ProductId);
            var minCost = costContext.MinCostFor(item.ItemKind, item.ProductId);
            if (maxCost is null || minCost is null || !OfferPriceFloor.IsBelowCost(item.OfferPrice, maxCost))
                continue;

            var units = costContext.UnitsFor(item.ItemKind, item.ProductId);
            string code, name;
            decimal basePrice;
            if (item.ItemKind == OfferItemKind.Assembly && assemblies.TryGetValue(item.ProductId, out var build))
            {
                code = build.Code;
                name = build.PublicTitleAr ?? build.PublicTitleEn ?? build.Name;
                basePrice = build.SalePrice;
            }
            else if (item.ItemKind == OfferItemKind.StockItem && stocks.TryGetValue(item.ProductId, out var stock))
            {
                code = stock.Code;
                name = stock.ModelName;
                basePrice = stock.Price + (stock.AloneExtra ?? 0m);
            }
            else if (products.TryGetValue(item.ProductId, out var prod))
            {
                code = prod.Sku;
                name = prod.Name;
                basePrice = prod.BasePrice;
            }
            else
            {
                continue;
            }

            int availableUnits, affectedCount, partnerUnits;
            decimal minLoss, maxLoss, maxExposure;
            if (item.ItemKind == OfferItemKind.Assembly)
            {
                var copies = assemblies.TryGetValue(item.ProductId, out var a) ? Math.Max(1, a.Copies) : 1;
                availableUnits = copies;
                affectedCount = copies;
                minLoss = decimal.Round(Math.Max(0m, minCost.Value - item.OfferPrice), 2);
                maxLoss = decimal.Round(Math.Max(0m, maxCost.Value - item.OfferPrice), 2);
                maxExposure = decimal.Round(maxLoss * copies, 2);
                partnerUnits = units.Count(u => u.PartnerId is not null);
            }
            else
            {
                availableUnits = units.Count;
                var belowUnits = units.Where(u => u.AcquisitionCost > item.OfferPrice).ToList();
                affectedCount = belowUnits.Count;
                minLoss = belowUnits.Count == 0 ? 0m : decimal.Round(belowUnits.Min(u => u.AcquisitionCost - item.OfferPrice), 2);
                maxLoss = belowUnits.Count == 0 ? 0m : decimal.Round(belowUnits.Max(u => u.AcquisitionCost - item.OfferPrice), 2);
                maxExposure = decimal.Round(belowUnits.Sum(u => u.AcquisitionCost - item.OfferPrice), 2);
                partnerUnits = belowUnits.Count(u => u.PartnerId is not null);
            }

            impactItems.Add(new OfferBelowCostItemImpactView(
                item.ProductId, item.ItemKind, code, name, basePrice, item.OfferPrice,
                minCost.Value, maxCost.Value, availableUnits, affectedCount,
                minLoss, maxLoss, maxExposure, partnerUnits));
        }

        var snapshotHash = ComputeSnapshotScopeHash(offer, list, costContext, impactItems);
        var previewScopeHash = ComputePreviewScopeHash(snapshotHash, offer.RowVersion);
        var alreadyApproved = offer.BelowCostApproved
            && offer.EndsAtUtc is not null
            && offer.BelowCostScopeEndsAtUtc == offer.EndsAtUtc
            && string.Equals(offer.BelowCostScopeHash, snapshotHash, StringComparison.Ordinal)
            && impactItems.Count > 0
            && list.Where(item => OfferPriceFloor.IsBelowCost(item.OfferPrice, costContext.MaxCostFor(item.ItemKind, item.ProductId)))
                .All(item => item.AllowBelowCost
                    && item.ApprovedMinOfferPrice == item.OfferPrice
                    && AllBelowCostUnitsApprovedWithinSnapshot(item, costContext));

        var view = new OfferBelowCostImpactView(
            offer.Id,
            offer.RowVersion,
            offer.Status,
            offer.StartsAtUtc,
            offer.EndsAtUtc,
            offer.EndsAtUtc is not null,
            alreadyApproved,
            previewScopeHash,
            impactItems,
            impactItems.Sum(i => i.AffectedUnitsCount),
            decimal.Round(impactItems.Sum(i => i.MaxTotalExposure), 2),
            impactItems.Any(i => i.PartnerFinancedUnitsCount > 0));
        return (view, snapshotHash);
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
            await MapItemsAsync(db, offer.Items, cancellationToken),
            offer.BelowCostApproved,
            offer.BelowCostApprovedByUserAccountId,
            offer.BelowCostApprovedAtUtc,
            offer.BelowCostApprovalReason,
            offer.BelowCostScopeEndsAtUtc);

    private static async Task<IReadOnlyList<OfferItemView>> MapItemsAsync(
        StorefrontDbContext db,
        IEnumerable<OfferItem> items,
        CancellationToken cancellationToken,
        OfferCostContext? publicCostFloor = null,
        OfferVisibilityContext? publicVisibility = null,
        Offer? publicOffer = null,
        DateTimeOffset? publicNow = null)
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
                if (publicVisibility is not null && (build.Status != "Published" || !publicVisibility.IsAssemblyVisible(build.Id))) continue;
                var allowBelow = publicOffer is not null && publicNow is not null && publicCostFloor is not null
                    && ResolveActiveBelowCostScope(publicOffer, item, publicNow.Value, publicCostFloor, OfferItemKind.Assembly, item.ProductId).AllowBelowCost;
                if (publicCostFloor is not null && item.AllowBelowCost && !allowBelow) continue;
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.Assembly, item.ProductId), build.SalePrice, allowBelow);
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
                if (publicVisibility is not null && (stock.IsHidden || !publicVisibility.IsStockVisible(stock.Id))) continue;
                var basePrice = stock.Price + (stock.AloneExtra ?? 0m);
                var allowBelow = publicOffer is not null && publicNow is not null && publicCostFloor is not null
                    && ResolveActiveBelowCostScope(publicOffer, item, publicNow.Value, publicCostFloor, OfferItemKind.StockItem, item.ProductId).AllowBelowCost;
                if (publicCostFloor is not null && item.AllowBelowCost && !allowBelow) continue;
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.StockItem, item.ProductId), basePrice, allowBelow);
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
                if (publicVisibility is not null && product.Status != "Published") continue;
                var allowBelow = publicOffer is not null && publicNow is not null && publicCostFloor is not null
                    && ResolveActiveBelowCostScope(publicOffer, item, publicNow.Value, publicCostFloor, OfferItemKind.Product, item.ProductId).AllowBelowCost;
                if (publicCostFloor is not null && item.AllowBelowCost && !allowBelow) continue;
                var effectivePrice = publicCostFloor is null
                    ? item.OfferPrice
                    : OfferPriceFloor.EffectiveOfferPrice(item.OfferPrice, publicCostFloor.MinCostFor(OfferItemKind.Product, item.ProductId), product.BasePrice, allowBelow);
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
        bool allowBelowCostDraft,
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
        if (allowBelowCostDraft && endsAt is null)
            throw new StorefrontException(400, "A below-cost promotional offer must have an end date.");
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
            lockUnitsForShare: false,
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

            var maxCost = costContext.MaxCostFor(resolvedKind, targetId);
            if (!allowBelowCostDraft && OfferPriceFloor.IsBelowCost(offerPrice, maxCost))
                throw new StorefrontException(400, $"Offer price ({offerPrice:0.##}) cannot be below the item's acquisition cost.");

            normalizedItems.Add(new NormalizedOfferItem(targetId, resolvedKind, discountType, discountValue, offerPrice, sort++));
        }

        return new NormalizedOffer(
            titleAr, titleEn, descriptionAr, descriptionEn, startsAt, endsAt,
            Math.Clamp(input.Priority, -1000, 1000), normalizedItems);
    }

    private static async Task<OfferCostContext> LoadOfferCostContextAsync(
        StorefrontDbContext db,
        IEnumerable<OfferItem> items,
        bool lockUnitsForShare = false,
        CancellationToken cancellationToken = default)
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
            : await db.Database.SqlQuery<AssemblyUnitRow>(
                    $"SELECT \"AssemblyId\" AS \"AssemblyId\", \"UnitId\" AS \"UnitId\" FROM assembly_units WHERE \"AssemblyId\" = ANY({assemblyIds})")
                .ToListAsync(cancellationToken);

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
        List<OfferUnitCostRow> units;
        if (stockIdArray.Length == 0 && productIds.Length == 0 && reservedUnitIds.Length == 0)
        {
            units = [];
        }
        else if (lockUnitsForShare)
        {
            units = await db.Database.SqlQuery<OfferUnitCostRow>(
                    $"SELECT id AS \"Id\", stock_item_id AS \"StockItemId\", product_id AS \"ProductId\", acquisition_cost AS \"AcquisitionCost\", status AS \"Status\", partner_id AS \"PartnerId\" FROM inventory_units WHERE (status = 'Available' AND (stock_item_id = ANY({stockIdArray}) OR product_id = ANY({productIds}))) OR id = ANY({reservedUnitIds}) ORDER BY id FOR SHARE")
                .ToListAsync(cancellationToken);
        }
        else
        {
            units = await db.Database.SqlQuery<OfferUnitCostRow>(
                    $"SELECT id AS \"Id\", stock_item_id AS \"StockItemId\", product_id AS \"ProductId\", acquisition_cost AS \"AcquisitionCost\", status AS \"Status\", partner_id AS \"PartnerId\" FROM inventory_units WHERE (status = 'Available' AND (stock_item_id = ANY({stockIdArray}) OR product_id = ANY({productIds}))) OR id = ANY({reservedUnitIds}) ORDER BY id")
                .ToListAsync(cancellationToken);
        }

        var unitsByStock = units.Where(u => u.Status == "Available")
            .GroupBy(u => u.StockItemId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<OfferUnitCostRow>)g.ToList());
        var minCostByStock = unitsByStock.ToDictionary(kv => kv.Key, kv => kv.Value.Min(u => u.AcquisitionCost));
        var maxCostByStock = unitsByStock.ToDictionary(kv => kv.Key, kv => kv.Value.Max(u => u.AcquisitionCost));

        var unitsByProduct = new Dictionary<Guid, IReadOnlyList<OfferUnitCostRow>>();
        var minCostByProduct = new Dictionary<Guid, decimal>();
        var maxCostByProduct = new Dictionary<Guid, decimal>();
        foreach (var pid in productIds)
        {
            var direct = units.Where(u => u.Status == "Available" && u.ProductId == pid);
            var viaStock = productStockIds.TryGetValue(pid, out var sids)
                ? sids.Where(unitsByStock.ContainsKey).SelectMany(sid => unitsByStock[sid])
                : [];
            var all = direct.Concat(viaStock).GroupBy(u => u.Id).Select(g => g.First()).ToList();
            unitsByProduct[pid] = all;
            if (all.Count > 0)
            {
                minCostByProduct[pid] = all.Min(u => u.AcquisitionCost);
                maxCostByProduct[pid] = all.Max(u => u.AcquisitionCost);
            }
        }

        var unitById = units.ToDictionary(u => u.Id);
        var unitsByAssembly = new Dictionary<Guid, IReadOnlyList<OfferUnitCostRow>>();
        var minCostByAssembly = new Dictionary<Guid, decimal>();
        var maxCostByAssembly = new Dictionary<Guid, decimal>();
        foreach (var (aid, assembly) in assemblies)
        {
            if (assembly.StockMode == "DisplayOnly")
            {
                if (plannedStockIdsByAssembly.TryGetValue(aid, out var sids) && sids.Count > 0)
                {
                    var minSum = 0m;
                    var maxSum = 0m;
                    var hasAnyCost = false;
                    var asmUnits = new List<OfferUnitCostRow>();
                    foreach (var sid in sids)
                    {
                        if (minCostByStock.TryGetValue(sid, out var partMin) && maxCostByStock.TryGetValue(sid, out var partMax))
                        {
                            minSum += partMin;
                            maxSum += partMax;
                            hasAnyCost = true;
                            asmUnits.AddRange(unitsByStock[sid]);
                        }
                    }
                    unitsByAssembly[aid] = asmUnits.GroupBy(u => u.Id).Select(g => g.First()).ToList();
                    if (hasAnyCost)
                    {
                        minCostByAssembly[aid] = decimal.Round(minSum, 2);
                        maxCostByAssembly[aid] = decimal.Round(maxSum, 2);
                    }
                }
            }
            else
            {
                var linked = assemblyUnits.Where(au => au.AssemblyId == aid).ToList();
                if (linked.Count > 0)
                {
                    var asmUnits = linked.Where(au => unitById.ContainsKey(au.UnitId)).Select(au => unitById[au.UnitId]).ToList();
                    unitsByAssembly[aid] = asmUnits;
                    var sum = decimal.Round(asmUnits.Sum(u => u.AcquisitionCost), 2);
                    minCostByAssembly[aid] = sum;
                    maxCostByAssembly[aid] = sum;
                }
            }
        }

        return new OfferCostContext(minCostByStock, maxCostByStock, minCostByProduct, maxCostByProduct,
            minCostByAssembly, maxCostByAssembly, unitsByStock, unitsByProduct, unitsByAssembly);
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

    private sealed record AssemblyUnitRow(Guid AssemblyId, Guid UnitId);
    private sealed record StockWithBoardExtraRow(Guid Id, decimal? WithBoardExtra);
    private sealed record OfferUnitCostRow(Guid Id, Guid StockItemId, Guid? ProductId, decimal AcquisitionCost, string Status, Guid? PartnerId);

    private sealed record OfferCostContext(
        IReadOnlyDictionary<Guid, decimal> StockItemMinCosts,
        IReadOnlyDictionary<Guid, decimal> StockItemMaxCosts,
        IReadOnlyDictionary<Guid, decimal> ProductMinCosts,
        IReadOnlyDictionary<Guid, decimal> ProductMaxCosts,
        IReadOnlyDictionary<Guid, decimal> AssemblyMinCosts,
        IReadOnlyDictionary<Guid, decimal> AssemblyMaxCosts,
        IReadOnlyDictionary<Guid, IReadOnlyList<OfferUnitCostRow>> StockUnits,
        IReadOnlyDictionary<Guid, IReadOnlyList<OfferUnitCostRow>> ProductUnits,
        IReadOnlyDictionary<Guid, IReadOnlyList<OfferUnitCostRow>> AssemblyUnits)
    {
        public static readonly OfferCostContext Empty = new(
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, decimal>(),
            new Dictionary<Guid, IReadOnlyList<OfferUnitCostRow>>(),
            new Dictionary<Guid, IReadOnlyList<OfferUnitCostRow>>(),
            new Dictionary<Guid, IReadOnlyList<OfferUnitCostRow>>());

        public decimal? MinCostFor(string itemKind, Guid targetId) => itemKind switch
        {
            OfferItemKind.StockItem => StockItemMinCosts.TryGetValue(targetId, out var c) ? c : null,
            OfferItemKind.Assembly => AssemblyMinCosts.TryGetValue(targetId, out var c) ? c : null,
            _ => ProductMinCosts.TryGetValue(targetId, out var c) ? c : null
        };

        public decimal? MaxCostFor(string itemKind, Guid targetId) => itemKind switch
        {
            OfferItemKind.StockItem => StockItemMaxCosts.TryGetValue(targetId, out var c) ? c : null,
            OfferItemKind.Assembly => AssemblyMaxCosts.TryGetValue(targetId, out var c) ? c : null,
            _ => ProductMaxCosts.TryGetValue(targetId, out var c) ? c : null
        };

        public IReadOnlyList<OfferUnitCostRow> UnitsFor(string itemKind, Guid targetId) => itemKind switch
        {
            OfferItemKind.StockItem => StockUnits.TryGetValue(targetId, out var u) ? u : [],
            OfferItemKind.Assembly => AssemblyUnits.TryGetValue(targetId, out var u) ? u : [],
            _ => ProductUnits.TryGetValue(targetId, out var u) ? u : []
        };
    }

    private static async Task<OfferVisibilityContext> LoadOfferVisibilityContextAsync(
        StorefrontDbContext db,
        IEnumerable<OfferItem> items,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var list = items.ToList();
        if (list.Count == 0) return OfferVisibilityContext.Empty;
        var stockIds = list.Where(i => i.ItemKind == OfferItemKind.StockItem).Select(i => i.ProductId).Distinct().ToArray();
        var assemblyIds = list.Where(i => i.ItemKind == OfferItemKind.Assembly).Select(i => i.ProductId).Distinct().ToArray();
        HashSet<Guid> visibleStocks = [];
        if (stockIds.Length > 0)
        {
            var rows = await db.Database.SqlQuery<Guid>(
                    $"SELECT id AS \"Value\" FROM stock_items WHERE id = ANY({stockIds}) AND NOT is_hidden AND photo_count >= 3 AND (publish_at_utc IS NULL OR publish_at_utc <= {now}) AND (unpublish_at_utc IS NULL OR unpublish_at_utc > {now})")
                .ToListAsync(cancellationToken);
            visibleStocks = [.. rows];
        }
        HashSet<Guid> visibleAssemblies = [];
        if (assemblyIds.Length > 0)
        {
            var rows = await db.Database.SqlQuery<Guid>(
                    $"SELECT id AS \"Value\" FROM assemblies WHERE id = ANY({assemblyIds}) AND status = 'Published' AND (publish_at_utc IS NULL OR publish_at_utc <= {now}) AND (unpublish_at_utc IS NULL OR unpublish_at_utc > {now})")
                .ToListAsync(cancellationToken);
            visibleAssemblies = [.. rows];
        }
        return new OfferVisibilityContext(visibleStocks, visibleAssemblies);
    }

    private sealed record OfferVisibilityContext(IReadOnlySet<Guid> VisibleStocks, IReadOnlySet<Guid> VisibleAssemblies)
    {
        public static readonly OfferVisibilityContext Empty = new(new HashSet<Guid>(), new HashSet<Guid>());
        public bool IsStockVisible(Guid id) => VisibleStocks.Contains(id);
        public bool IsAssemblyVisible(Guid id) => VisibleAssemblies.Contains(id);
    }

    private static string Required(string? value, int max, string field)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new StorefrontException(400, $"{field} is required.");
        var text = value.Trim().Normalize(System.Text.NormalizationForm.FormC);
        if (text.Length > max)
            throw new StorefrontException(400, $"{field} is too long.");
        if (text.Contains('<') || text.Contains('>') || text.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')))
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
        if (text.Contains('<') || text.Contains('>') || text.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')))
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
