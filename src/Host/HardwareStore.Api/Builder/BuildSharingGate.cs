using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;

/// <summary>
/// The store switch for customers' saved builds (<c>controls.buildSharingEnabled</c>, off by default): while it is off every customer
/// endpoint of saved builds, the customer-builds gallery and reactions answers 404, as if the feature were not there.
/// </summary>
public static class BuildSharingGate
{
    public static TBuilder RequireBuildSharing<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (context, next) =>
        {
            var settings = context.HttpContext.RequestServices.GetRequiredService<StoreSettingsService>();
            if (!(await settings.GetAdminAsync(context.HttpContext.RequestAborted)).Controls.BuildSharingEnabled)
                throw new StorefrontException(404, "This feature is not available.");
            return await next(context);
        });
}
