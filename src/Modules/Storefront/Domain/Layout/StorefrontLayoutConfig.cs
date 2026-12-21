using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

/// <summary>
/// Full storefront visual and structural layout managed from the single-place Customizer.
/// Serialized as JSONB with a published live copy, an optional unpublished draft, and append-only revision history.
/// </summary>
public sealed record StorefrontLayoutConfig(
    HeaderLayoutConfig? Header = null,
    HomepageLayoutConfig? Homepage = null,
    CatalogLayoutConfig? Catalog = null,
    FooterLayoutConfig? Footer = null)
{
    public const int MaxCustomSections = 12;
    public const int MaxManualItemCodes = 24;

    public static StorefrontLayoutConfig Default(StoreControlSettings? legacyControls = null)
    {
        var controls = (legacyControls ?? new StoreControlSettings()).WithResolvedSections();
        var sections = controls.HomepageSections
            .Select(s => new CustomizerSectionConfig(
                Id: s.Key,
                Type: CustomizerSectionType.BuiltIn,
                Visible: s.Visible,
                MobileVisible: s.Visible,
                TitleAr: null,
                TitleEn: null,
                SourceMode: CustomizerSectionSource.Auto,
                CategorySlug: null,
                Condition: CustomizerConditionFilter.All,
                ItemCodes: [],
                ItemLimit: s.Key == "latest" ? 10 : 12,
                ColumnsDesktop: 4,
                ColumnsMobile: 2,
                LayoutStyle: CustomizerSectionLayout.Rail))
            .ToArray();

        var announcement = string.IsNullOrWhiteSpace(controls.AnnouncementText) ? null : controls.AnnouncementText.Trim();
        return new StorefrontLayoutConfig(
            Header: HeaderLayoutConfig.Default(announcement),
            Homepage: new HomepageLayoutConfig(
                HeroLayout: IsValidHeroLayout(controls.HeroLayout) ? controls.HeroLayout : "split",
                MobileHeroLayout: MobileHeroLayouts.Inherit,
                StripColumnsDesktop: 2,
                StripColumnsMobile: 1,
                Sections: sections),
            Catalog: CatalogLayoutConfig.Default(),
            Footer: FooterLayoutConfig.Default());
    }

    public static bool IsValidHeroLayout(string? layout) =>
        layout is "split" or "fullSlider" or "static" or "collage";

    public static readonly IReadOnlySet<string> ValidBuiltInSectionKeys =
        new HashSet<string>(HomepageSectionKey.All, StringComparer.Ordinal);

    public StorefrontLayoutConfig Normalize() => new(
        Header: (Header ?? HeaderLayoutConfig.Default()).Normalize(),
        Homepage: (Homepage ?? HomepageLayoutConfig.Default()).Normalize(),
        Catalog: (Catalog ?? CatalogLayoutConfig.Default()).Normalize(),
        Footer: (Footer ?? FooterLayoutConfig.Default()).Normalize());
}

public static class HeaderNavLinkKeys
{
    public static readonly string[] DefaultOrder =
        ["builds", "builder", "new", "used", "offers", "warranty", "sell"];

    public static readonly IReadOnlySet<string> Valid =
        new HashSet<string>(DefaultOrder, StringComparer.Ordinal);
}

public sealed record HeaderNavLinkConfig(string Key, bool Visible = true);

public sealed record HeaderLayoutConfig(
    bool ShowTopBar = true,
    bool ShowAnnouncement = false,
    string? AnnouncementTextAr = null,
    string? AnnouncementTextEn = null,
    bool StickyHeader = true,
    IReadOnlyList<HeaderNavLinkConfig>? NavLinks = null)
{
    public static HeaderLayoutConfig Default(string? legacyAnnouncement = null) => new(
        ShowTopBar: true,
        ShowAnnouncement: !string.IsNullOrWhiteSpace(legacyAnnouncement),
        AnnouncementTextAr: legacyAnnouncement,
        AnnouncementTextEn: legacyAnnouncement,
        StickyHeader: true,
        NavLinks: HeaderNavLinkKeys.DefaultOrder.Select(k => new HeaderNavLinkConfig(k, true)).ToArray());

    public HeaderLayoutConfig Normalize()
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var normalized = new List<HeaderNavLinkConfig>(HeaderNavLinkKeys.DefaultOrder.Length);
        if (NavLinks is not null)
        {
            foreach (var link in NavLinks)
            {
                if (link is null || string.IsNullOrWhiteSpace(link.Key)) continue;
                var key = link.Key.Trim();
                if (!HeaderNavLinkKeys.Valid.Contains(key) || !seen.Add(key)) continue;
                normalized.Add(new HeaderNavLinkConfig(key, link.Visible));
            }
        }
        foreach (var key in HeaderNavLinkKeys.DefaultOrder)
        {
            if (seen.Add(key))
                normalized.Add(new HeaderNavLinkConfig(key, true));
        }

        return new HeaderLayoutConfig(
            ShowTopBar: ShowTopBar,
            ShowAnnouncement: ShowAnnouncement,
            AnnouncementTextAr: ContentText.Optional(AnnouncementTextAr, 300, "Arabic announcement text"),
            AnnouncementTextEn: ContentText.Optional(AnnouncementTextEn, 300, "English announcement text"),
            StickyHeader: StickyHeader,
            NavLinks: normalized);
    }
}

public static class MobileHeroLayouts
{
    public const string Inherit = "inherit";
    public const string FullSlider = "fullSlider";
    public const string Static = "static";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Inherit, FullSlider, Static
    };
}

public static class CustomizerSectionType
{
    public const string BuiltIn = "builtIn";
    public const string ProductCollection = "productCollection";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        BuiltIn, ProductCollection
    };
}

public static class CustomizerSectionSource
{
    public const string Auto = "auto";
    public const string Category = "category";
    public const string Manual = "manual";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Auto, Category, Manual
    };
}

public static class CustomizerConditionFilter
{
    public const string All = "all";
    public const string New = "New";
    public const string Used = "Used";

    public static readonly IReadOnlySet<string> Valid = new HashSet<string>(StringComparer.Ordinal)
    {
        All, New, Used
    };
}

public static class CustomizerSectionLayout
{
    public const string Rail = "rail";
    public const string Grid = "grid";
    public const string Compact = "compact";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Rail, Grid, Compact
    };
}

public sealed record CustomizerSectionConfig(
    string Id,
    string Type = CustomizerSectionType.BuiltIn,
    bool Visible = true,
    bool MobileVisible = true,
    string? TitleAr = null,
    string? TitleEn = null,
    string SourceMode = CustomizerSectionSource.Auto,
    string? CategorySlug = null,
    string Condition = CustomizerConditionFilter.All,
    IReadOnlyList<string>? ItemCodes = null,
    int ItemLimit = 12,
    int ColumnsDesktop = 4,
    int ColumnsMobile = 2,
    string LayoutStyle = CustomizerSectionLayout.Rail);

/// <summary>Only layout references are versioned. Live availability always comes from the banner service.</summary>
public sealed record BannerRowConfig(string Layout, IReadOnlyList<Guid> BannerIds, bool ReverseMobile = false)
{
    public static IReadOnlyList<BannerRowConfig> Validate(IReadOnlyList<BannerRowConfig>? rows)
    {
        if (rows is null) return [];
        if (rows.Count > 24) throw new StorefrontException(400, "Too many banner rows.");
        var assigned = new HashSet<Guid>();
        foreach (var row in rows)
        {
            var slots = row?.Layout switch
            {
                "full" => 1,
                "equal" or "wideFirst" or "wideLast" => 2,
                "thirds" => 3,
                _ => 0
            };
            if (slots == 0 || row?.BannerIds is not { Count: > 0 } ids || ids.Count > slots ||
                ids.Any(id => id == Guid.Empty || !assigned.Add(id)))
                throw new StorefrontException(400, "Invalid or repeated banner in the row layout.");
        }
        return rows;
    }
}

public sealed record HomepageLayoutConfig(
    string HeroLayout = "split",
    string MobileHeroLayout = MobileHeroLayouts.Inherit,
    int StripColumnsDesktop = 2,
    int StripColumnsMobile = 1,
    IReadOnlyList<CustomizerSectionConfig>? Sections = null,
    IReadOnlyList<BannerRowConfig>? BannerRows = null)
{
    private static readonly Regex SafeSectionId = new("^[a-zA-Z0-9_-]{2,64}$", RegexOptions.Compiled);

    public static HomepageLayoutConfig Default() => new(
        HeroLayout: "split",
        MobileHeroLayout: MobileHeroLayouts.Inherit,
        StripColumnsDesktop: 2,
        StripColumnsMobile: 1,
        Sections: HomepageSectionKey.All
            .Select(key => new CustomizerSectionConfig(
                Id: key,
                Type: CustomizerSectionType.BuiltIn,
                Visible: true,
                MobileVisible: true,
                ItemLimit: key == "latest" ? 10 : 12))
            .ToArray());

    public HomepageLayoutConfig Normalize()
    {
        var hero = string.IsNullOrWhiteSpace(HeroLayout) ? "split" : HeroLayout.Trim();
        if (!StorefrontLayoutConfig.IsValidHeroLayout(hero))
            throw new StorefrontException(400, "Hero layout is invalid.");

        var mobileHero = string.IsNullOrWhiteSpace(MobileHeroLayout) ? MobileHeroLayouts.Inherit : MobileHeroLayout.Trim();
        if (!MobileHeroLayouts.All.Contains(mobileHero))
            throw new StorefrontException(400, "Mobile hero layout is invalid.");

        var stripDesktop = Math.Clamp(StripColumnsDesktop, 1, 4);
        var stripMobile = Math.Clamp(StripColumnsMobile, 1, 2);

        var seenIds = new HashSet<string>(StringComparer.Ordinal);
        var result = new List<CustomizerSectionConfig>();
        var customCount = 0;

        if (Sections is not null)
        {
            foreach (var entry in Sections)
            {
                if (entry is null || string.IsNullOrWhiteSpace(entry.Id)) continue;
                var id = entry.Id.Trim();
                if (!SafeSectionId.IsMatch(id) || !seenIds.Add(id)) continue;

                var isBuiltIn = StorefrontLayoutConfig.ValidBuiltInSectionKeys.Contains(id);
                var type = isBuiltIn
                    ? CustomizerSectionType.BuiltIn
                    : CustomizerSectionType.ProductCollection;

                if (!isBuiltIn)
                {
                    if (++customCount > StorefrontLayoutConfig.MaxCustomSections)
                        throw new StorefrontException(400, $"At most {StorefrontLayoutConfig.MaxCustomSections} custom homepage sections are allowed.");
                }

                var sourceMode = string.IsNullOrWhiteSpace(entry.SourceMode)
                    ? CustomizerSectionSource.Auto
                    : entry.SourceMode.Trim();
                if (!CustomizerSectionSource.All.Contains(sourceMode))
                    throw new StorefrontException(400, "Section source mode is invalid.");

                var condition = string.IsNullOrWhiteSpace(entry.Condition)
                    ? CustomizerConditionFilter.All
                    : entry.Condition.Trim();
                if (!CustomizerConditionFilter.Valid.Contains(condition))
                    throw new StorefrontException(400, "Section condition filter is invalid.");

                var layoutStyle = string.IsNullOrWhiteSpace(entry.LayoutStyle)
                    ? CustomizerSectionLayout.Rail
                    : entry.LayoutStyle.Trim();
                if (!CustomizerSectionLayout.All.Contains(layoutStyle))
                    throw new StorefrontException(400, "Section layout style is invalid.");

                var titleAr = ContentText.Optional(entry.TitleAr, 160, "Section Arabic title");
                var titleEn = ContentText.Optional(entry.TitleEn, 160, "Section English title");
                var categorySlug = ContentText.Optional(entry.CategorySlug, 160, "Section category slug")?.ToLowerInvariant();
                var codes = (entry.ItemCodes ?? [])
                    .Where(c => !string.IsNullOrWhiteSpace(c))
                    .Select(c => c.Trim())
                    .Where(c => c.Length <= 40)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(StorefrontLayoutConfig.MaxManualItemCodes)
                    .ToArray();

                result.Add(new CustomizerSectionConfig(
                    Id: id,
                    Type: type,
                    Visible: entry.Visible,
                    MobileVisible: entry.MobileVisible,
                    TitleAr: titleAr,
                    TitleEn: titleEn,
                    SourceMode: sourceMode,
                    CategorySlug: sourceMode == CustomizerSectionSource.Category ? categorySlug : null,
                    Condition: condition,
                    ItemCodes: sourceMode == CustomizerSectionSource.Manual ? codes : [],
                    ItemLimit: Math.Clamp(entry.ItemLimit <= 0 ? 12 : entry.ItemLimit, 2, 24),
                    ColumnsDesktop: Math.Clamp(entry.ColumnsDesktop <= 0 ? 4 : entry.ColumnsDesktop, 2, 6),
                    ColumnsMobile: Math.Clamp(entry.ColumnsMobile <= 0 ? 2 : entry.ColumnsMobile, 1, 2),
                    LayoutStyle: layoutStyle));
            }
        }

        // Ensure every built-in section always exists in the ordered list (appended at end if omitted).
        foreach (var builtInKey in HomepageSectionKey.All)
        {
            if (seenIds.Add(builtInKey))
            {
                result.Add(new CustomizerSectionConfig(
                    Id: builtInKey,
                    Type: CustomizerSectionType.BuiltIn,
                    Visible: true,
                    MobileVisible: true,
                    ItemLimit: builtInKey == "latest" ? 10 : 12));
            }
        }

        return new HomepageLayoutConfig(
            HeroLayout: hero,
            MobileHeroLayout: mobileHero,
            StripColumnsDesktop: stripDesktop,
            StripColumnsMobile: stripMobile,
            Sections: result,
            BannerRows: BannerRowConfig.Validate(BannerRows));
    }
}

public static class CatalogCardVariants
{
    public const string Grid = "grid";
    public const string Compact = "compact";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Grid, Compact
    };
}

public sealed record CatalogLayoutConfig(
    string CardVariant = CatalogCardVariants.Grid,
    bool ShowSpecsOnCard = true,
    bool ShowBrandOnCard = true,
    bool ShowQuickView = true,
    int DesktopGridColumns = 4,
    int MobileGridColumns = 2)
{
    public static CatalogLayoutConfig Default() => new();

    public CatalogLayoutConfig Normalize()
    {
        var variant = string.IsNullOrWhiteSpace(CardVariant) ? CatalogCardVariants.Grid : CardVariant.Trim();
        if (!CatalogCardVariants.All.Contains(variant))
            throw new StorefrontException(400, "Catalog card variant is invalid.");

        return new CatalogLayoutConfig(
            CardVariant: variant,
            ShowSpecsOnCard: ShowSpecsOnCard,
            ShowBrandOnCard: ShowBrandOnCard,
            ShowQuickView: ShowQuickView,
            DesktopGridColumns: Math.Clamp(DesktopGridColumns <= 0 ? 4 : DesktopGridColumns, 3, 5),
            MobileGridColumns: Math.Clamp(MobileGridColumns <= 0 ? 2 : MobileGridColumns, 1, 2));
    }
}

public sealed record FooterLayoutConfig(
    bool ShowContactBlock = true,
    bool ShowPaymentMarks = true,
    bool ShowSocialLinks = true,
    string? TaglineAr = null,
    string? TaglineEn = null)
{
    public static FooterLayoutConfig Default() => new();

    public FooterLayoutConfig Normalize() => new(
        ShowContactBlock: ShowContactBlock,
        ShowPaymentMarks: ShowPaymentMarks,
        ShowSocialLinks: ShowSocialLinks,
        TaglineAr: ContentText.Optional(TaglineAr, 300, "Arabic footer tagline"),
        TaglineEn: ContentText.Optional(TaglineEn, 300, "English footer tagline"));
}

/// <summary>Singleton persisted customizer state: published live layout + optional draft.</summary>
public sealed class StorefrontLayoutState
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;
    public required string PublishedJson { get; set; }
    public string? DraftJson { get; set; }
    public int PublishedVersion { get; set; } = 1;
    public DateTimeOffset PublishedAtUtc { get; set; }
    public Guid? PublishedByUserId { get; set; }
    public DateTimeOffset? DraftUpdatedAtUtc { get; set; }
    public Guid? DraftUpdatedByUserId { get; set; }
    public long RowVersion { get; set; } = 1;
}

/// <summary>Append-only snapshot of every published storefront layout version for rollback and auditing.</summary>
public sealed class StorefrontLayoutRevision
{
    public Guid Id { get; set; }
    public int VersionNumber { get; set; }
    public required string ConfigJson { get; set; }
    public string? Note { get; set; }
    public Guid? PublishedByUserId { get; set; }
    public DateTimeOffset PublishedAtUtc { get; set; }
}

public sealed record StorefrontLayoutRevisionSummary(
    Guid Id,
    int VersionNumber,
    string? Note,
    Guid? PublishedByUserId,
    DateTimeOffset PublishedAtUtc);

public sealed record StorefrontLayoutPublicView(
    StorefrontLayoutConfig Config,
    int Version,
    bool IsDraftPreview,
    DateTimeOffset? PublishedAtUtc);

public sealed record StorefrontCustomizerAdminView(
    StorefrontLayoutConfig Published,
    StorefrontLayoutConfig? Draft,
    bool HasDraft,
    int PublishedVersion,
    DateTimeOffset? PublishedAtUtc,
    DateTimeOffset? DraftUpdatedAtUtc,
    long RowVersion,
    IReadOnlyList<StorefrontLayoutRevisionSummary> Revisions);

public sealed record StorefrontLayoutDraftRequest(StorefrontLayoutConfig Config, long RowVersion);
public sealed record StorefrontLayoutDiscardRequest(long RowVersion);
public sealed record StorefrontLayoutPublishRequest(StorefrontLayoutConfig? Config, string? Note, long RowVersion);
public sealed record StorefrontLayoutRollbackRequest(int TargetVersion, long RowVersion);

public static class StorefrontLayoutJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static string Serialize(StorefrontLayoutConfig config) => JsonSerializer.Serialize(config, Options);

    public static StorefrontLayoutConfig Deserialize(string? json, StoreControlSettings? fallbackControls = null)
    {
        if (string.IsNullOrWhiteSpace(json))
            return StorefrontLayoutConfig.Default(fallbackControls);
        try
        {
            var parsed = JsonSerializer.Deserialize<StorefrontLayoutConfig>(json, Options);
            return parsed is null ? StorefrontLayoutConfig.Default(fallbackControls) : parsed.Normalize();
        }
        catch (JsonException)
        {
            return StorefrontLayoutConfig.Default(fallbackControls);
        }
    }
}

public static class StorefrontLayoutConfiguration
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<StorefrontLayoutState>(entity =>
        {
            entity.ToTable("storefront_layout_state");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(x => x.PublishedJson).HasColumnName("published_json").HasColumnType("jsonb").IsRequired();
            entity.Property(x => x.DraftJson).HasColumnName("draft_json").HasColumnType("jsonb");
            entity.Property(x => x.PublishedVersion).HasColumnName("published_version").HasDefaultValue(1);
            entity.Property(x => x.PublishedAtUtc).HasColumnName("published_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(x => x.PublishedByUserId).HasColumnName("published_by_user_id");
            entity.Property(x => x.DraftUpdatedAtUtc).HasColumnName("draft_updated_at_utc").HasColumnType("timestamp with time zone");
            entity.Property(x => x.DraftUpdatedByUserId).HasColumnName("draft_updated_by_user_id");
            entity.Property(x => x.RowVersion).HasColumnName("row_version").HasDefaultValue(1L).IsConcurrencyToken();
        });

        model.Entity<StorefrontLayoutRevision>(entity =>
        {
            entity.ToTable("storefront_layout_revisions");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(x => x.VersionNumber).HasColumnName("version_number");
            entity.Property(x => x.ConfigJson).HasColumnName("config_json").HasColumnType("jsonb").IsRequired();
            entity.Property(x => x.Note).HasColumnName("note").HasMaxLength(300);
            entity.Property(x => x.PublishedByUserId).HasColumnName("published_by_user_id");
            entity.Property(x => x.PublishedAtUtc).HasColumnName("published_at_utc").HasColumnType("timestamp with time zone");
            entity.HasIndex(x => x.VersionNumber).IsUnique().HasDatabaseName("ux_storefront_layout_revisions_version");
        });
    }
}
