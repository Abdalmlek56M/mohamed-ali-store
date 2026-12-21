using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class StoreSettingsPostgreSqlTests(StoreAdminPostgreSqlFixture fixture)
    : IClassFixture<StoreAdminPostgreSqlFixture>
{
    [Fact]
    public async Task Fresh_database_reads_the_default_sections()
    {
        var service = (await fixture.CreateDatabaseAsync()).CreateStoreSettingsService();

        var settings = await service.GetAdminAsync();

        Assert.Equal(1L, settings.RowVersion);
        Assert.Equal("Mohamed Ali Computer Store", settings.StoreInfo.Name);
        Assert.Equal(10_000m, settings.Payment.DepositThreshold);
        Assert.Equal(10m, settings.Payment.DepositPercent);
        Assert.False(settings.Reviews.Enabled);
        Assert.False(settings.Controls.WarrantyEnabled);
        Assert.False((await service.GetPublicAsync()).Controls.WarrantyEnabled);
        Assert.Equal(9, settings.LeadSources.Sources.Count);
        Assert.Equal(4, settings.WarrantyOptions.Options.Count);
        Assert.Equal(HomepageSectionKey.All, settings.Controls.HomepageSections.Select(section => section.Key));
    }

    [Fact]
    public async Task Watermark_settings_ignore_the_legacy_article_opt_in_on_read_and_write()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var db = database.CreateStorefrontContext();
        var legacy = new WatermarkSettings { Enabled = true, ApplyToArticles = true, Position = "Center" };
        var row = await db.StoreSettings.SingleAsync();
        row.Watermark = legacy;
        await db.SaveChangesAsync();

        var service = database.CreateStoreSettingsService();
        var effective = legacy with { ApplyToArticles = false };
        var initial = await service.GetAdminAsync();
        Assert.Equal(effective, initial.Watermark);

        var saved = await service.UpdateSectionAsync(legacy, initial.RowVersion, await CreateActorAsync(database));
        Assert.Equal(effective, saved.Watermark);
        await db.Entry(row).ReloadAsync();
        Assert.Equal(effective, row.Watermark);
    }

    [Fact]
    public async Task The_warranty_switch_round_trips_to_the_admin_and_public_views()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var initial = await service.GetAdminAsync();

        await service.UpdateSectionAsync(initial.Controls with { WarrantyEnabled = true }, initial.RowVersion, await CreateActorAsync(database));

        Assert.True((await service.GetAdminAsync()).Controls.WarrantyEnabled);
        Assert.True((await service.GetPublicAsync()).Controls.WarrantyEnabled);
    }

    [Fact]
    public async Task Updating_a_section_persists_it_bumps_the_version_and_audits()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();

        var shipped = await service.UpdateSectionAsync(
            new ShippingSettings
            {
                DefaultFee = 120m,
                Groups = [new() { Name = "القاهرة الكبرى", Fee = 80m, Governorates = ["c", "GZ"] }]
            },
            initial.RowVersion,
            actorId);
        var contacts = await service.UpdateSectionAsync(
            new ContactLinkSettings { Links = [new() { Platform = ContactPlatform.WhatsApp, Value = "+20 100 000 0000" }] },
            shipped.RowVersion,
            actorId);

        Assert.Equal(initial.RowVersion + 2, contacts.RowVersion);
        var reloaded = await service.GetAdminAsync();
        Assert.Equal(contacts.RowVersion, reloaded.RowVersion);
        Assert.Equal(["C", "GZ"], reloaded.Shipping.Groups[0].Governorates);
        Assert.Equal(120m, reloaded.Shipping.DefaultFee);
        Assert.Equal("201000000000", Assert.Single(reloaded.ContactLinks.Links).Value);
        Assert.Equal(initial.Payment, reloaded.Payment);
        Assert.Equal(initial.StoreInfo, reloaded.StoreInfo);

        await using var audit = database.CreateAuditContext();
        var events = await audit.SecurityAuditEvents.Select(entry => entry.EventType).ToListAsync();
        Assert.Equal(2, events.Count(type => type == "Storefront.SettingsUpdated"));
    }

    [Fact]
    public async Task Public_view_lists_only_links_shown_on_the_site()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();
        await service.UpdateSectionAsync(
            new ContactLinkSettings
            {
                Links =
                [
                    new() { Platform = ContactPlatform.WhatsApp, Value = "201000000000" },
                    new() { Platform = ContactPlatform.Facebook, Value = "https://facebook.com/mas", ShowOnSite = false }
                ]
            },
            initial.RowVersion,
            actorId);

        var view = await service.GetPublicAsync();

        Assert.Equal(ContactPlatform.WhatsApp, Assert.Single(view.ContactLinks).Platform);
    }

    [Fact]
    public async Task Shipping_rates_list_every_governorate_with_its_group_or_default_fee_and_the_pickup_address()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();
        var withShipping = await service.UpdateSectionAsync(
            new ShippingSettings
            {
                DefaultFee = 120m,
                DefaultDeliveryTime = "خلال 4-5 أيام",
                Groups = [new() { Name = "القاهرة الكبرى", Fee = 80m, DeliveryTime = "خلال 2-3 أيام", Governorates = ["C", "GZ"] }]
            },
            initial.RowVersion,
            actorId);
        await service.UpdateSectionAsync(
            new StoreInfoSettings { Name = "محمد علي", PickupAddress = "شارع التحرير" }, withShipping.RowVersion, actorId);

        var rates = await service.GetShippingRatesAsync();

        Assert.True(rates.PickupEnabled);
        Assert.Equal("شارع التحرير", rates.PickupAddress);
        Assert.Equal(27, rates.Governorates.Count);
        Assert.Equal(new GovernorateShippingRate("GZ", "الجيزة", 80m, "خلال 2-3 أيام", "Giza"), rates.Governorates.Single(rate => rate.Code == "GZ"));
        Assert.Equal(new GovernorateShippingRate("LX", "الأقصر", 120m, "خلال 4-5 أيام", "Luxor"), rates.Governorates.Single(rate => rate.Code == "LX"));
    }

    [Fact]
    public async Task The_checkout_quote_marks_free_shipping_and_says_what_is_missing()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();

        var untouched = await service.QuoteCheckoutAsync("ASN", 20_000m, false);
        Assert.Equal((false, (decimal?)null), (untouched.FreeShipping, untouched.FreeShippingRemaining));

        await service.UpdateSectionAsync(
            new ShippingSettings { DefaultFee = 120m, FreeShippingEnabled = true, FreeShippingMinimum = 5_000m }, initial.RowVersion, actorId);

        var below = await service.QuoteCheckoutAsync("ASN", 4_000m, false);
        Assert.Equal((120m, false, (decimal?)1_000m, 120m), (below.ShippingFee, below.FreeShipping, below.FreeShippingRemaining, below.UpfrontTotal));

        var reached = await service.QuoteCheckoutAsync("ASN", 5_000m, false);
        Assert.Equal((0m, true, (decimal?)null, 0m), (reached.ShippingFee, reached.FreeShipping, reached.FreeShippingRemaining, reached.UpfrontTotal));

        var pickup = await service.QuoteCheckoutAsync(null, 1_000m, true);
        Assert.Equal((0m, false, (decimal?)null), (pickup.ShippingFee, pickup.FreeShipping, pickup.FreeShippingRemaining));
    }

    [Fact]
    public async Task Checkout_quote_applies_shipping_group_default_pickup_and_deposit()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();
        await service.UpdateSectionAsync(
            new ShippingSettings
            {
                DefaultFee = 120m,
                Groups = [new() { Name = "القاهرة الكبرى", Fee = 80m, Governorates = ["C", "GZ"] }]
            },
            initial.RowVersion,
            actorId);

        var grouped = await service.QuoteCheckoutAsync("gz", 5_000m, false);
        Assert.Equal(80m, grouped.ShippingFee);
        Assert.Equal(80m, grouped.UpfrontTotal);
        Assert.Equal(0m, grouped.Deposit);

        var other = await service.QuoteCheckoutAsync("ASN", 20_000m, false);
        Assert.Equal(120m, other.ShippingFee);
        Assert.Equal(2_000m, other.Deposit);
        Assert.Equal(2_120m, other.UpfrontTotal);

        var pickup = await service.QuoteCheckoutAsync(null, 20_000m, true);
        Assert.Equal(0m, pickup.ShippingFee);
        Assert.Equal(0m, pickup.UpfrontTotal);

        var unknown = await Assert.ThrowsAsync<StorefrontException>(() => service.QuoteCheckoutAsync("XX", 100m, false));
        Assert.Equal(400, unknown.StatusCode);
    }

    [Fact]
    public async Task Invalid_value_is_rejected_and_nothing_is_saved()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();

        var invalid = await Assert.ThrowsAsync<StorefrontException>(() =>
            service.UpdateSectionAsync(new InvoiceSettings { NumberPrefix = "IN1" }, initial.RowVersion, actorId));

        Assert.Equal(400, invalid.StatusCode);
        Assert.Equal(initial.RowVersion, (await service.GetAdminAsync()).RowVersion);
    }

    [Fact]
    public async Task Stale_and_concurrent_writes_return_conflict()
    {
        var database = await fixture.CreateDatabaseAsync();
        var service = database.CreateStoreSettingsService();
        var actorId = await CreateActorAsync(database);
        var initial = await service.GetAdminAsync();

        var unavailable = await Assert.ThrowsAsync<StorefrontException>(() =>
            service.UpdateSectionAsync(new ReviewSettings { Enabled = true }, initial.RowVersion, actorId));
        Assert.Equal(409, unavailable.StatusCode);
        Assert.False((await service.GetPublicAsync()).Reviews.Enabled);
        var first = await service.UpdateSectionAsync(new ReviewSettings { MinimumCountToShowStars = 4 }, initial.RowVersion, actorId);
        var stale = await Assert.ThrowsAsync<StorefrontException>(() =>
            service.UpdateSectionAsync(new ReviewSettings(), initial.RowVersion, actorId));
        Assert.Equal(409, stale.StatusCode);

        var attempts = await Task.WhenAll(
            CaptureAsync(service, first.RowVersion, actorId, 5),
            CaptureAsync(service, first.RowVersion, actorId, 6));
        Assert.Equal(1, attempts.Count(attempt => attempt is null));
        Assert.Equal(1, attempts.Count(attempt => attempt?.StatusCode == 409));
    }

    private static async Task<StorefrontException?> CaptureAsync(
        StoreSettingsService service,
        long rowVersion,
        Guid actorId,
        int minimumCount)
    {
        try
        {
            await service.UpdateSectionAsync(
                new ReviewSettings { MinimumCountToShowStars = minimumCount }, rowVersion, actorId);
            return null;
        }
        catch (StorefrontException exception)
        {
            return exception;
        }
    }

    private static async Task<Guid> CreateActorAsync(StoreAdminDatabase database)
    {
        await using var db = database.CreateIdentityContext();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var person = new Person
        {
            Id = Guid.CreateVersion7(),
            FullName = "Settings Actor",
            Email = "settings-actor@example.test",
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
            Username = "settings-actor",
            NormalizedUsername = IdentityLoginService.NormalizeIdentifier("settings-actor"),
            Email = "settings-actor@example.test",
            NormalizedEmail = IdentityLoginService.NormalizeIdentifier("settings-actor@example.test"),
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
