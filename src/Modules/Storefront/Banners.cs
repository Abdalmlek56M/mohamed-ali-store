using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

public static class BannerLinkType
{
    public const string None = "none";
    public const string Product = "product";
    public const string Category = "category";
    public const string Build = "build";
    public const string Url = "url";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        None, Product, Category, Build, Url
    };
}

public static class BannerTone
{
    public const string Navy = "navy";
    public const string Brand = "brand";
    public const string Light = "light";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Navy, Brand, Light
    };
}

public static class BannerPlacement
{
    public const string Hero = "hero";
    public const string Strip = "strip";
    public const string Side = "side";
    public const string Section = "section";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Hero, Strip, Side, Section
    };
}

public static class BannerDisplayMode
{
    public const string Cover = "cover";
    public const string Contain = "contain";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Cover, Contain
    };
}

public static class BannerOverlayStrength
{
    public const string None = "none";
    public const string Auto = "auto";
    public const string Strong = "strong";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        None, Auto, Strong
    };
}

public sealed class StoreBanner
{
    public Guid Id { get; set; }
    public required string TitleAr { get; set; }
    public required string TitleEn { get; set; }
    public string? SubtitleAr { get; set; }
    public string? SubtitleEn { get; set; }
    public string? CtaLabelAr { get; set; }
    public string? CtaLabelEn { get; set; }
    public string? ImageStorageKey { get; set; }
    public string? MobileImageStorageKey { get; set; }
    public int FocalX { get; set; } = 50;
    public int FocalY { get; set; } = 50;
    public int MobileFocalX { get; set; } = 50;
    public int MobileFocalY { get; set; } = 50;
    public string DisplayMode { get; set; } = BannerDisplayMode.Cover;
    public string OverlayStrength { get; set; } = BannerOverlayStrength.Auto;
    public string LinkType { get; set; } = BannerLinkType.None;
    public string? LinkTarget { get; set; }
    public string Tone { get; set; } = BannerTone.Navy;
    public string Placement { get; set; } = BannerPlacement.Hero;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset? StartsAtUtc { get; set; }
    public DateTimeOffset? EndsAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
}

public sealed record StoreBannerView(
    Guid Id,
    string TitleAr,
    string TitleEn,
    string? SubtitleAr,
    string? SubtitleEn,
    string? CtaLabelAr,
    string? CtaLabelEn,
    string? ImageStorageKey,
    string? MobileImageStorageKey,
    int FocalX,
    int FocalY,
    int MobileFocalX,
    int MobileFocalY,
    string DisplayMode,
    string OverlayStrength,
    string LinkType,
    string? LinkTarget,
    string Tone,
    string Placement,
    int SortOrder,
    bool IsActive,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    long RowVersion);

public sealed record StoreBannerInput(
    string? TitleAr,
    string? TitleEn,
    string? SubtitleAr,
    string? SubtitleEn,
    string? CtaLabelAr,
    string? CtaLabelEn,
    string? LinkType,
    string? LinkTarget,
    string? Tone,
    string? Placement,
    int SortOrder,
    bool IsActive,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    int FocalX = 50,
    int FocalY = 50,
    int MobileFocalX = 50,
    int MobileFocalY = 50,
    string? DisplayMode = null,
    string? OverlayStrength = null);

public sealed record StoreBannerUpdateRequest(
    string? TitleAr,
    string? TitleEn,
    string? SubtitleAr,
    string? SubtitleEn,
    string? CtaLabelAr,
    string? CtaLabelEn,
    string? LinkType,
    string? LinkTarget,
    string? Tone,
    string? Placement,
    int SortOrder,
    bool IsActive,
    DateTimeOffset? StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    long RowVersion,
    int FocalX = 50,
    int FocalY = 50,
    int MobileFocalX = 50,
    int MobileFocalY = 50,
    string? DisplayMode = null,
    string? OverlayStrength = null);

public sealed record StoreBannerReorderRequest(IReadOnlyList<Guid> OrderedIds);

public sealed record BannerImageChange(StoreBannerView Banner, string? PreviousKey);
public sealed record BannerDeletedKeys(string? DesktopImageKey, string? MobileImageKey);

public static class BannerModelConfiguration
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<StoreBanner>(entity =>
        {
            entity.ToTable("store_banners", table =>
            {
                table.HasCheckConstraint("ck_store_banners_link_type", "link_type IN ('none','product','category','build','url')");
                table.HasCheckConstraint("ck_store_banners_tone", "tone IN ('navy','brand','light')");
                table.HasCheckConstraint("ck_store_banners_placement", "placement IN ('hero','strip','side','section')");
                table.HasCheckConstraint("ck_store_banners_display_mode", "display_mode IN ('cover','contain')");
                table.HasCheckConstraint("ck_store_banners_overlay_strength", "overlay_strength IN ('none','auto','strong')");
                table.HasCheckConstraint("ck_store_banners_focal", "focal_x BETWEEN 0 AND 100 AND focal_y BETWEEN 0 AND 100 AND mobile_focal_x BETWEEN 0 AND 100 AND mobile_focal_y BETWEEN 0 AND 100");
                table.HasCheckConstraint("ck_store_banners_window", "starts_at_utc IS NULL OR ends_at_utc IS NULL OR ends_at_utc > starts_at_utc");
            });
            entity.HasKey(b => b.Id);
            entity.Property(b => b.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(b => b.TitleAr).HasColumnName("title_ar").HasMaxLength(200).IsRequired();
            entity.Property(b => b.TitleEn).HasColumnName("title_en").HasMaxLength(200).IsRequired();
            entity.Property(b => b.SubtitleAr).HasColumnName("subtitle_ar").HasMaxLength(400);
            entity.Property(b => b.SubtitleEn).HasColumnName("subtitle_en").HasMaxLength(400);
            entity.Property(b => b.CtaLabelAr).HasColumnName("cta_label_ar").HasMaxLength(80);
            entity.Property(b => b.CtaLabelEn).HasColumnName("cta_label_en").HasMaxLength(80);
            entity.Property(b => b.ImageStorageKey).HasColumnName("image_storage_key").HasMaxLength(300);
            entity.Property(b => b.MobileImageStorageKey).HasColumnName("mobile_image_storage_key").HasMaxLength(300);
            entity.Property(b => b.FocalX).HasColumnName("focal_x").HasDefaultValue(50);
            entity.Property(b => b.FocalY).HasColumnName("focal_y").HasDefaultValue(50);
            entity.Property(b => b.MobileFocalX).HasColumnName("mobile_focal_x").HasDefaultValue(50);
            entity.Property(b => b.MobileFocalY).HasColumnName("mobile_focal_y").HasDefaultValue(50);
            entity.Property(b => b.DisplayMode).HasColumnName("display_mode").HasMaxLength(16).HasDefaultValue(BannerDisplayMode.Cover).IsRequired();
            entity.Property(b => b.OverlayStrength).HasColumnName("overlay_strength").HasMaxLength(16).HasDefaultValue(BannerOverlayStrength.Auto).IsRequired();
            entity.Property(b => b.LinkType).HasColumnName("link_type").HasMaxLength(16).HasDefaultValue(BannerLinkType.None).IsRequired();
            entity.Property(b => b.LinkTarget).HasColumnName("link_target").HasMaxLength(500);
            entity.Property(b => b.Tone).HasColumnName("tone").HasMaxLength(16).HasDefaultValue(BannerTone.Navy).IsRequired();
            entity.Property(b => b.Placement).HasColumnName("placement").HasMaxLength(16).HasDefaultValue(BannerPlacement.Hero).IsRequired();
            entity.Property(b => b.SortOrder).HasColumnName("sort_order").HasDefaultValue(0);
            entity.Property(b => b.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            entity.Property(b => b.StartsAtUtc).HasColumnName("starts_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(b => b.EndsAtUtc).HasColumnName("ends_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(b => b.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(b => b.UpdatedAtUtc).HasColumnName("updated_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(b => b.RowVersion).HasColumnName("row_version").HasDefaultValue(1L).IsConcurrencyToken();
            entity.HasIndex(b => new { b.IsActive, b.Placement, b.SortOrder }).HasDatabaseName("ix_store_banners_active_placement");
        });
    }
}

public sealed class BannerService(
    IDbContextFactory<StorefrontDbContext> contextFactory,
    TimeProvider timeProvider)
{
    public async Task<IReadOnlyList<StoreBannerView>> GetPublicAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var banners = await db.StoreBanners.AsNoTracking()
            .Where(b => b.IsActive &&
                        (b.StartsAtUtc == null || b.StartsAtUtc <= now) &&
                        (b.EndsAtUtc == null || b.EndsAtUtc > now))
            .OrderBy(b => b.SortOrder)
            .ThenByDescending(b => b.UpdatedAtUtc)
            .ThenBy(b => b.Id)
            .ToListAsync(cancellationToken);
        return banners.Select(Map).ToList();
    }

    public async Task<IReadOnlyList<StoreBannerView>> ListAdminAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banners = await db.StoreBanners.AsNoTracking()
            .OrderBy(b => b.SortOrder)
            .ThenByDescending(b => b.UpdatedAtUtc)
            .ThenBy(b => b.Id)
            .ToListAsync(cancellationToken);
        return banners.Select(Map).ToList();
    }

    public async Task<StoreBannerView> CreateAsync(StoreBannerInput input, CancellationToken cancellationToken = default)
    {
        var norm = Normalize(input);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var banner = new StoreBanner
        {
            Id = Guid.CreateVersion7(),
            TitleAr = norm.TitleAr,
            TitleEn = norm.TitleEn,
            SubtitleAr = norm.SubtitleAr,
            SubtitleEn = norm.SubtitleEn,
            CtaLabelAr = norm.CtaLabelAr,
            CtaLabelEn = norm.CtaLabelEn,
            LinkType = norm.LinkType,
            LinkTarget = norm.LinkTarget,
            Tone = norm.Tone,
            Placement = norm.Placement,
            SortOrder = norm.SortOrder,
            IsActive = norm.IsActive,
            StartsAtUtc = norm.StartsAtUtc,
            EndsAtUtc = norm.EndsAtUtc,
            FocalX = norm.FocalX,
            FocalY = norm.FocalY,
            MobileFocalX = norm.MobileFocalX,
            MobileFocalY = norm.MobileFocalY,
            DisplayMode = norm.DisplayMode,
            OverlayStrength = norm.OverlayStrength,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        db.StoreBanners.Add(banner);
        await db.SaveChangesAsync(cancellationToken);
        return Map(banner);
    }

    public async Task<StoreBannerView> UpdateAsync(Guid id, StoreBannerUpdateRequest request, CancellationToken cancellationToken = default)
    {
        var norm = Normalize(new StoreBannerInput(
            request.TitleAr, request.TitleEn, request.SubtitleAr, request.SubtitleEn,
            request.CtaLabelAr, request.CtaLabelEn, request.LinkType, request.LinkTarget,
            request.Tone, request.Placement, request.SortOrder, request.IsActive,
            request.StartsAtUtc, request.EndsAtUtc,
            request.FocalX, request.FocalY, request.MobileFocalX, request.MobileFocalY,
            request.DisplayMode, request.OverlayStrength));
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banner = await db.StoreBanners.SingleOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Banner was not found.");
        if (banner.RowVersion != request.RowVersion)
            throw new StorefrontException(409, "The banner was changed by another user.");
        banner.TitleAr = norm.TitleAr;
        banner.TitleEn = norm.TitleEn;
        banner.SubtitleAr = norm.SubtitleAr;
        banner.SubtitleEn = norm.SubtitleEn;
        banner.CtaLabelAr = norm.CtaLabelAr;
        banner.CtaLabelEn = norm.CtaLabelEn;
        banner.LinkType = norm.LinkType;
        banner.LinkTarget = norm.LinkTarget;
        banner.Tone = norm.Tone;
        banner.Placement = norm.Placement;
        banner.SortOrder = norm.SortOrder;
        banner.IsActive = norm.IsActive;
        banner.StartsAtUtc = norm.StartsAtUtc;
        banner.EndsAtUtc = norm.EndsAtUtc;
        banner.FocalX = norm.FocalX;
        banner.FocalY = norm.FocalY;
        banner.MobileFocalX = norm.MobileFocalX;
        banner.MobileFocalY = norm.MobileFocalY;
        banner.DisplayMode = norm.DisplayMode;
        banner.OverlayStrength = norm.OverlayStrength;
        banner.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        banner.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return Map(banner);
    }

    public async Task<BannerDeletedKeys> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banner = await db.StoreBanners.SingleOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Banner was not found.");
        var imageKey = banner.ImageStorageKey;
        var mobileKey = banner.MobileImageStorageKey;
        db.StoreBanners.Remove(banner);
        await db.SaveChangesAsync(cancellationToken);
        return new BannerDeletedKeys(imageKey, mobileKey);
    }

    public async Task<BannerImageChange> SetImageAsync(Guid id, string? storageKey, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banner = await db.StoreBanners.SingleOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Banner was not found.");
        var previous = banner.ImageStorageKey;
        banner.ImageStorageKey = storageKey;
        banner.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        banner.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return new BannerImageChange(Map(banner), previous);
    }

    public async Task<BannerImageChange> SetMobileImageAsync(Guid id, string? storageKey, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banner = await db.StoreBanners.SingleOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new StorefrontException(404, "Banner was not found.");
        var previous = banner.MobileImageStorageKey;
        banner.MobileImageStorageKey = storageKey;
        banner.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        banner.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return new BannerImageChange(Map(banner), previous);
    }

    public async Task<IReadOnlyList<StoreBannerView>> ReorderAsync(IReadOnlyList<Guid> orderedIds, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var banners = await db.StoreBanners
            .OrderBy(b => b.SortOrder)
            .ThenByDescending(b => b.UpdatedAtUtc)
            .ThenBy(b => b.Id)
            .ToListAsync(cancellationToken);
        var byId = banners.ToDictionary(b => b.Id);
        var requested = orderedIds.Distinct().Where(byId.ContainsKey).ToList();
        var requestedIds = requested.ToHashSet();
        var reordered = requested.Select(id => byId[id])
            .Concat(banners.Where(b => !requestedIds.Contains(b.Id)))
            .ToList();
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        for (var order = 0; order < reordered.Count; order++)
        {
            var banner = reordered[order];
            if (banner.SortOrder == order) continue;
            banner.SortOrder = order;
            banner.UpdatedAtUtc = now;
            banner.RowVersion++;
        }
        await db.SaveChangesAsync(cancellationToken);
        return reordered.Select(Map).ToList();
    }

    private static StoreBannerView Map(StoreBanner b) =>
        new(b.Id, b.TitleAr, b.TitleEn, b.SubtitleAr, b.SubtitleEn, b.CtaLabelAr, b.CtaLabelEn,
            b.ImageStorageKey, b.MobileImageStorageKey, b.FocalX, b.FocalY, b.MobileFocalX, b.MobileFocalY,
            b.DisplayMode, b.OverlayStrength, b.LinkType, b.LinkTarget, b.Tone, b.Placement, b.SortOrder, b.IsActive,
            b.StartsAtUtc, b.EndsAtUtc, b.CreatedAtUtc, b.UpdatedAtUtc, b.RowVersion);

    private static NormalizedBanner Normalize(StoreBannerInput input)
    {
        var titleAr = ContentText.Required(input.TitleAr, 200, "Arabic title");
        var titleEn = ContentText.Required(input.TitleEn, 200, "English title");
        var subtitleAr = ContentText.Optional(input.SubtitleAr, 400, "Arabic subtitle");
        var subtitleEn = ContentText.Optional(input.SubtitleEn, 400, "English subtitle");
        var ctaAr = ContentText.Optional(input.CtaLabelAr, 80, "Arabic button label");
        var ctaEn = ContentText.Optional(input.CtaLabelEn, 80, "English button label");
        var linkType = string.IsNullOrWhiteSpace(input.LinkType) ? BannerLinkType.None : input.LinkType.Trim().ToLowerInvariant();
        if (!BannerLinkType.All.Contains(linkType))
            throw new StorefrontException(400, "Banner link type is invalid.");
        var linkTarget = ContentText.Optional(input.LinkTarget, 500, "Link target");
        if (linkType == BannerLinkType.None)
        {
            linkTarget = null;
        }
        else if (string.IsNullOrWhiteSpace(linkTarget))
        {
            throw new StorefrontException(400, "Link target is required for the chosen link type.");
        }
        else if (linkType == BannerLinkType.Url &&
                 !linkTarget.StartsWith('/') &&
                 !linkTarget.StartsWith("https://", StringComparison.OrdinalIgnoreCase) &&
                 !linkTarget.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
        {
            throw new StorefrontException(400, "Custom banner URL must start with /, https://, or http://.");
        }

        var tone = string.IsNullOrWhiteSpace(input.Tone) ? BannerTone.Navy : input.Tone.Trim().ToLowerInvariant();
        if (!BannerTone.All.Contains(tone))
            throw new StorefrontException(400, "Banner tone is invalid.");

        var placement = string.IsNullOrWhiteSpace(input.Placement) ? BannerPlacement.Hero : input.Placement.Trim().ToLowerInvariant();
        if (!BannerPlacement.All.Contains(placement))
            throw new StorefrontException(400, "Banner placement is invalid.");

        var displayMode = string.IsNullOrWhiteSpace(input.DisplayMode) ? BannerDisplayMode.Cover : input.DisplayMode.Trim().ToLowerInvariant();
        if (!BannerDisplayMode.All.Contains(displayMode))
            throw new StorefrontException(400, "Banner display mode is invalid.");

        var overlayStrength = string.IsNullOrWhiteSpace(input.OverlayStrength) ? BannerOverlayStrength.Auto : input.OverlayStrength.Trim().ToLowerInvariant();
        if (!BannerOverlayStrength.All.Contains(overlayStrength))
            throw new StorefrontException(400, "Banner overlay strength is invalid.");

        var starts = input.StartsAtUtc?.ToUniversalTime();
        var ends = input.EndsAtUtc?.ToUniversalTime();
        if (starts is not null && ends is not null && ends <= starts)
            throw new StorefrontException(400, "The banner end time must be after its start time.");

        return new NormalizedBanner(titleAr, titleEn, subtitleAr, subtitleEn, ctaAr, ctaEn,
            linkType, linkTarget, tone, placement, Math.Clamp(input.SortOrder, -1000, 1000),
            input.IsActive, starts, ends,
            Math.Clamp(input.FocalX, 0, 100),
            Math.Clamp(input.FocalY, 0, 100),
            Math.Clamp(input.MobileFocalX, 0, 100),
            Math.Clamp(input.MobileFocalY, 0, 100),
            displayMode, overlayStrength);
    }

    private sealed record NormalizedBanner(
        string TitleAr, string TitleEn, string? SubtitleAr, string? SubtitleEn,
        string? CtaLabelAr, string? CtaLabelEn, string LinkType, string? LinkTarget,
        string Tone, string Placement, int SortOrder, bool IsActive,
        DateTimeOffset? StartsAtUtc, DateTimeOffset? EndsAtUtc,
        int FocalX, int FocalY, int MobileFocalX, int MobileFocalY,
        string DisplayMode, string OverlayStrength);
}
