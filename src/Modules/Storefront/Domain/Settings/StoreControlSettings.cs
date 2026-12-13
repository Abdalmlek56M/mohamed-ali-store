namespace HardwareStore.Modules.Storefront;

public static class HomepageSectionKey
{
    public static readonly IReadOnlyList<string> All =
        ["hero", "categories", "brands", "offers", "discovery", "guide", "latest", "closing"];
}

public sealed record HomepageSection
{
    public string Key { get; init; } = string.Empty;
    public bool Visible { get; init; } = true;
}

/// <summary>Switches that change what the storefront shows, plus the homepage section order.</summary>
public sealed record StoreControlSettings : IStoreSettingsSection<StoreControlSettings>
{
    public static string Key => "controls";
    public static StoreControlSettings Read(StoreSettings settings) => settings.Controls;
    public static void Write(StoreSettings settings, StoreControlSettings value) => settings.Controls = value;

    public bool MaintenanceMode { get; init; }
    public string? MaintenanceTitleAr { get; init; }
    public string? MaintenanceTitleEn { get; init; }
    public string? MaintenanceMessageAr { get; init; }
    public string? MaintenanceMessageEn { get; init; }
    public DateTimeOffset? MaintenanceEndsAtUtc { get; init; }
    public string? AnnouncementText { get; init; }
    public bool ShowSoldOut { get; init; } = true;
    public bool ShowOfferCountdown { get; init; } = true;
    public bool GuestCheckoutEnabled { get; init; }
    /// <summary>The shop gives no warranty while this is off (default): no warranty page, no new warranty records, none on invoices or emails.</summary>
    public bool WarrantyEnabled { get; init; }
    /// <summary>
    /// The "our services" offer while this is off (default): no services page and no sell, trade-in, upgrade or service requests from
    /// customers. The admin inbox keeps every request; turning it back on restores the page and the forms.
    /// </summary>
    public bool ServicesEnabled { get; init; }
    /// <summary>
    /// Customers' saved builds while this is off (default): no saving or sharing a build from the builder, no shared-build links, no
    /// "my builds", no customer-builds gallery and no reactions. Saved rows stay in the database and the admin's moderation queue stays;
    /// turning it back on restores all of it.
    /// </summary>
    public bool BuildSharingEnabled { get; init; }
    public decimal MinimumOrderAmount { get; init; }
    public IReadOnlyList<HomepageSection> HomepageSections { get; init; } =
        HomepageSectionKey.All.Select(key => new HomepageSection { Key = key }).ToArray();

    public StoreControlSettings Normalize()
    {
        var sections = (HomepageSections ?? []).ToArray();
        var keys = sections.Select(section => section.Key).ToArray();
        if (keys.Length != HomepageSectionKey.All.Count ||
            !keys.Order(StringComparer.Ordinal).SequenceEqual(HomepageSectionKey.All.Order(StringComparer.Ordinal)))
            throw new StorefrontException(400,
                $"Homepage sections must list each of these once: {string.Join(", ", HomepageSectionKey.All)}.");
        return this with
        {
            MaintenanceTitleAr = ContentText.Optional(MaintenanceTitleAr, 160, "Arabic maintenance title"),
            MaintenanceTitleEn = ContentText.Optional(MaintenanceTitleEn, 160, "English maintenance title"),
            MaintenanceMessageAr = ContentText.Optional(MaintenanceMessageAr, 500, "Arabic maintenance message"),
            MaintenanceMessageEn = ContentText.Optional(MaintenanceMessageEn, 500, "English maintenance message"),
            MaintenanceEndsAtUtc = MaintenanceEndsAtUtc?.ToUniversalTime(),
            AnnouncementText = ContentText.Optional(AnnouncementText, 200, "Announcement"),
            MinimumOrderAmount = SettingsValues.Money(MinimumOrderAmount, "Minimum order amount"),
            HomepageSections = sections
        };
    }
}
