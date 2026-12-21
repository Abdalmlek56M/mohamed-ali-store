using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

public sealed class StorefrontCustomizerRulesTests
{
    [Fact]
    public void Banner_rows_preserve_legacy_settings_and_reject_ambiguous_assignments()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        Assert.Empty(new HomepageLayoutConfig().Normalize().BannerRows!);
        static HomepageLayoutConfig Normalize(params BannerRowConfig[] rows) =>
            new HomepageLayoutConfig(BannerRows: rows).Normalize();
        Assert.Throws<StorefrontException>(() => Normalize(new BannerRowConfig("full", [first, second])));
        Assert.Throws<StorefrontException>(() => Normalize(new BannerRowConfig("other", [first])));
        Assert.Throws<StorefrontException>(() => Normalize(new BannerRowConfig("equal", [Guid.Empty])));
        Assert.Throws<StorefrontException>(() => Normalize(new BannerRowConfig("thirds", [])));
        Assert.Throws<StorefrontException>(() => Normalize(new BannerRowConfig("full", [first]), new("equal", [second, first])));
        Assert.Throws<StorefrontException>(() => Normalize(Enumerable.Range(0, 25)
            .Select(_ => new BannerRowConfig("full", [Guid.NewGuid()])).ToArray()));
    }

    [Fact]
    public void Normalize_restores_missing_built_in_sections_and_clamps_custom_section_bounds()
    {
        var raw = new StorefrontLayoutConfig(
            Header: new HeaderLayoutConfig(
                ShowTopBar: false,
                ShowAnnouncement: true,
                AnnouncementTextAr: "  عرض اليوم  ",
                AnnouncementTextEn: "  Today deal  ",
                StickyHeader: false,
                NavLinks: [new HeaderNavLinkConfig("builder", true), new HeaderNavLinkConfig("unknown", true)]),
            Homepage: new HomepageLayoutConfig(
                HeroLayout: "fullSlider",
                MobileHeroLayout: "static",
                StripColumnsDesktop: 99,
                StripColumnsMobile: 0,
                Sections:
                [
                    new CustomizerSectionConfig("hero", Visible: true, MobileVisible: false),
                    new CustomizerSectionConfig(
                        Id: "featured-gpus",
                        Type: CustomizerSectionType.ProductCollection,
                        Visible: true,
                        MobileVisible: true,
                        TitleAr: "كروت شاشة مختارة",
                        TitleEn: "Featured GPUs",
                        SourceMode: CustomizerSectionSource.Manual,
                        ItemCodes: ["MA-0001", "ma-0001", "  MA-0002  "],
                        ItemLimit: 100,
                        ColumnsDesktop: 10,
                        ColumnsMobile: 9,
                        LayoutStyle: CustomizerSectionLayout.Grid)
                ]),
            Catalog: new CatalogLayoutConfig("compact", false, false, false, 12, 9),
            Footer: new FooterLayoutConfig(false, false, false, "  وصف  ", "  Tagline  "));

        var normalized = raw.Normalize();

        Assert.Equal("عرض اليوم", normalized.Header!.AnnouncementTextAr);
        Assert.Equal("Today deal", normalized.Header.AnnouncementTextEn);
        Assert.Equal(HeaderNavLinkKeys.DefaultOrder.Length, normalized.Header.NavLinks!.Count);
        Assert.Equal("builder", normalized.Header.NavLinks[0].Key);

        Assert.Equal("fullSlider", normalized.Homepage!.HeroLayout);
        Assert.Equal("static", normalized.Homepage.MobileHeroLayout);
        Assert.Equal(4, normalized.Homepage.StripColumnsDesktop);
        Assert.Equal(1, normalized.Homepage.StripColumnsMobile);
        Assert.Equal(HomepageSectionKey.All.Count + 1, normalized.Homepage.Sections!.Count);

        var custom = Assert.Single(normalized.Homepage.Sections, s => s.Id == "featured-gpus");
        Assert.Equal(CustomizerSectionType.ProductCollection, custom.Type);
        Assert.Equal(["MA-0001", "MA-0002"], custom.ItemCodes);
        Assert.Equal(24, custom.ItemLimit);
        Assert.Equal(6, custom.ColumnsDesktop);
        Assert.Equal(2, custom.ColumnsMobile);

        Assert.Equal("compact", normalized.Catalog!.CardVariant);
        Assert.Equal(5, normalized.Catalog.DesktopGridColumns);
        Assert.Equal(2, normalized.Catalog.MobileGridColumns);
        Assert.Equal("وصف", normalized.Footer!.TaglineAr);
    }

    [Fact]
    public void Normalize_rejects_invalid_hero_or_excess_custom_sections()
    {
        var badHero = new StorefrontLayoutConfig(Homepage: new HomepageLayoutConfig(HeroLayout: "invalid"));
        var ex1 = Assert.Throws<StorefrontException>(() => badHero.Normalize());
        Assert.Equal(400, ex1.StatusCode);

        var tooMany = Enumerable.Range(1, StorefrontLayoutConfig.MaxCustomSections + 1)
            .Select(i => new CustomizerSectionConfig($"custom-{i}", CustomizerSectionType.ProductCollection))
            .ToArray();
        var badSections = new StorefrontLayoutConfig(Homepage: new HomepageLayoutConfig(Sections: tooMany));
        var ex2 = Assert.Throws<StorefrontException>(() => badSections.Normalize());
        Assert.Equal(400, ex2.StatusCode);
    }
}

[Trait("Category", "RequiresDocker")]
public sealed class StorefrontCustomizerPostgreSqlTests(StoreAdminPostgreSqlFixture fixture)
    : IClassFixture<StoreAdminPostgreSqlFixture>
{
    [Fact]
    public async Task Draft_stays_isolated_from_public_until_publish_and_supports_rollback()
    {
        var database = await fixture.CreateDatabaseAsync();
        var customizer = database.CreateCustomizerService();
        var settings = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);

        var initial = await customizer.GetAdminAsync();
        Assert.False(initial.HasDraft);
        Assert.Equal(1, initial.PublishedVersion);

        var draftConfig = initial.Published with
        {
            Homepage = initial.Published.Homepage! with
            {
                HeroLayout = "fullSlider",
                BannerRows = [new BannerRowConfig("wideFirst", [Guid.NewGuid(), Guid.NewGuid()], true)],
                MobileHeroLayout = "static",
                Sections =
                [
                    .. initial.Published.Homepage.Sections!,
                    new CustomizerSectionConfig(
                        Id: "summer-picks",
                        Type: CustomizerSectionType.ProductCollection,
                        Visible: true,
                        MobileVisible: true,
                        TitleAr: "اختيارات المتجر",
                        TitleEn: "Store Picks",
                        SourceMode: CustomizerSectionSource.Manual,
                        ItemCodes: ["MA-0001"],
                        ItemLimit: 8,
                        ColumnsDesktop: 4,
                        ColumnsMobile: 2,
                        LayoutStyle: CustomizerSectionLayout.Grid)
                ]
            }
        };

        var afterDraft = await customizer.SaveDraftAsync(draftConfig, initial.RowVersion, actorId);
        Assert.True(afterDraft.HasDraft);
        Assert.Equal(1, afterDraft.PublishedVersion);

        // Live public visitors MUST NOT see the draft.
        var publicLive = await customizer.GetPublicAsync(previewDraft: false);
        Assert.False(publicLive.IsDraftPreview);
        Assert.Equal("split", publicLive.Config.Homepage!.HeroLayout);
        Assert.Empty(publicLive.Config.Homepage.BannerRows ?? []);
        Assert.DoesNotContain(publicLive.Config.Homepage.Sections!, s => s.Id == "summer-picks");

        // Authorized preview MUST see the draft.
        var publicPreview = await customizer.GetPublicAsync(previewDraft: true);
        Assert.True(publicPreview.IsDraftPreview);
        Assert.Equal("fullSlider", publicPreview.Config.Homepage!.HeroLayout);
        var row = Assert.Single(publicPreview.Config.Homepage.BannerRows!);
        Assert.Equal(draftConfig.Homepage!.BannerRows![0].BannerIds, row.BannerIds);
        Assert.True(row.ReverseMobile);
        Assert.Contains(publicPreview.Config.Homepage.Sections!, s => s.Id == "summer-picks");

        // Stale rowVersion fails with 409.
        var conflict = await Assert.ThrowsAsync<StorefrontException>(() =>
            customizer.PublishAsync(null, "stale", initial.RowVersion, actorId));
        Assert.Equal(409, conflict.StatusCode);

        // Conscious publish promotes draft to v2, clears draft, creates v1 baseline + v2 revision, syncs StoreSettings.
        var published = await customizer.PublishAsync(null, "Launch full slider + store picks", afterDraft.RowVersion, actorId);
        Assert.False(published.HasDraft);
        Assert.Equal(2, published.PublishedVersion);
        Assert.Equal(2, published.Revisions.Count);
        Assert.Equal("fullSlider", (await customizer.GetPublicAsync(previewDraft: false)).Config.Homepage!.HeroLayout);
        Assert.Equal("fullSlider", (await settings.GetPublicAsync()).Controls.HeroLayout);

        // Rollback to v1 creates v3 restoring original "split" layout.
        var rolledBack = await customizer.RollbackAsync(1, published.RowVersion, actorId);
        Assert.Equal(3, rolledBack.PublishedVersion);
        Assert.Equal(3, rolledBack.Revisions.Count);
        Assert.Equal("split", rolledBack.Published.Homepage!.HeroLayout);
        Assert.Equal("split", (await customizer.GetPublicAsync(previewDraft: false)).Config.Homepage!.HeroLayout);

        // Security audit trail recorded draft save, publish, and rollback.
        await using var audit = database.CreateAuditContext();
        var events = await audit.SecurityAuditEvents.Select(e => e.EventType).ToListAsync();
        Assert.Contains("Storefront.LayoutDraftSaved", events);
        Assert.Contains("Storefront.LayoutPublished", events);
        Assert.Contains("Storefront.LayoutRolledBack", events);
    }

    [Fact]
    public async Task Banner_supports_mobile_image_focal_points_and_extended_placements()
    {
        var database = await fixture.CreateDatabaseAsync();
        var banners = database.CreateBannerService();

        var created = await banners.CreateAsync(new StoreBannerInput(
            TitleAr: "عروض الصيف",
            TitleEn: "Summer Deals",
            SubtitleAr: "خصومات حقيقية",
            SubtitleEn: "Real savings",
            CtaLabelAr: "تصفح الآن",
            CtaLabelEn: "Browse Now",
            LinkType: BannerLinkType.Category,
            LinkTarget: "gpu",
            Tone: BannerTone.Navy,
            Placement: BannerPlacement.Section,
            SortOrder: 1,
            IsActive: true,
            StartsAtUtc: null,
            EndsAtUtc: null,
            FocalX: 25,
            FocalY: 75,
            MobileFocalX: 60,
            MobileFocalY: 40,
            DisplayMode: BannerDisplayMode.Cover,
            OverlayStrength: BannerOverlayStrength.Strong));

        Assert.Equal(BannerPlacement.Section, created.Placement);
        Assert.Equal(25, created.FocalX);
        Assert.Equal(75, created.FocalY);
        Assert.Equal(60, created.MobileFocalX);
        Assert.Equal(40, created.MobileFocalY);
        Assert.Equal(BannerDisplayMode.Cover, created.DisplayMode);
        Assert.Equal(BannerOverlayStrength.Strong, created.OverlayStrength);

        var desktop = await banners.SetImageAsync(created.Id, "banners/a/desktop.webp");
        var mobile = await banners.SetMobileImageAsync(created.Id, "banners/a/mobile.webp");
        Assert.Equal("banners/a/desktop.webp", mobile.Banner.ImageStorageKey);
        Assert.Equal("banners/a/mobile.webp", mobile.Banner.MobileImageStorageKey);

        var deleted = await banners.DeleteAsync(created.Id);
        Assert.Equal("banners/a/desktop.webp", deleted.DesktopImageKey);
        Assert.Equal("banners/a/mobile.webp", deleted.MobileImageKey);
    }

    private static async Task<Guid> CreateActorAsync(StoreAdminDatabase database)
    {
        await using var db = database.CreateIdentityContext();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var email = $"customizer-{suffix}@example.test";
        var person = new Person
        {
            Id = Guid.CreateVersion7(),
            FullName = "Customizer Actor",
            Email = email,
            IsEmployee = true,
            IsActive = true
        };
        await new PersonCodeGenerator(db, TimeProvider.System, TimeZoneInfo.Utc)
            .CreatePersonInCurrentTransactionAsync(person);
        var account = new UserAccount
        {
            Id = Guid.CreateVersion7(),
            PersonId = person.Id,
            Person = person,
            Username = $"customizer-{suffix}",
            NormalizedUsername = IdentityLoginService.NormalizeIdentifier($"customizer-{suffix}"),
            Email = email,
            NormalizedEmail = IdentityLoginService.NormalizeIdentifier(email),
            IsEmailVerified = true,
            IsActive = true,
            CreatedAtUtc = DateTimeOffset.UtcNow
        };
        db.UserAccounts.Add(account);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return account.Id;
    }
}
