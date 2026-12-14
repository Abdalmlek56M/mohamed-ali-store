using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Storefront;

/// <summary>
/// Resolves live store contact details, pickup address/hours and origin URLs for outgoing HTML/text emails
/// from <see cref="StoreSettingsService"/> + configured <see cref="OrderLinks"/>.
/// </summary>
public sealed class StoreEmailBrandingProvider(
    IServiceScopeFactory scopeFactory,
    OrderLinks links) : IEmailBrandingProvider
{
    public async Task<EmailBranding> GetAsync(CancellationToken cancellationToken = default)
    {
        var origin = links.TrackingBase.GetLeftPart(UriPartial.Authority);
        var manageDevices = $"{origin}/account/profile";
        try
        {
            using var scope = scopeFactory.CreateScope();
            var settings = await scope.ServiceProvider.GetRequiredService<StoreSettingsService>()
                .GetAdminAsync(cancellationToken);
            var whatsApp = settings.ContactLinks.Links
                .FirstOrDefault(l => l.Platform == ContactPlatform.WhatsApp)?.Value;
            var phone = settings.ContactLinks.Links
                .FirstOrDefault(l => l.Platform == ContactPlatform.Phone)?.Value;
            return new EmailBranding(
                SiteUrl: origin,
                WhatsAppNumber: whatsApp,
                PhoneNumber: phone,
                PickupAddress: settings.StoreInfo.PickupAddress,
                PickupHours: settings.StoreInfo.PickupHours,
                ManageDevicesUrl: manageDevices);
        }
        catch
        {
            return new EmailBranding(SiteUrl: origin, ManageDevicesUrl: manageDevices);
        }
    }
}
