using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>Warranty on/off comes from the "warranty" switch in the store controls settings.</summary>
public sealed class StoreWarrantyPolicy(StoreSettingsService settings) : IWarrantyPolicy
{
    public async Task<bool> IsEnabledAsync(CancellationToken cancellationToken = default) =>
        (await settings.GetAdminAsync(cancellationToken)).Controls.WarrantyEnabled;
}
