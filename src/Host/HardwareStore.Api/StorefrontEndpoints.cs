using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static class StorefrontEndpoints
{
    public static IEndpointRouteBuilder MapStorefrontEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/storefront/settings", GetPublicSettingsAsync).AllowAnonymous().CacheOutput("public-settings");
        endpoints.MapGet("/api/v1/storefront/layout", GetPublicLayoutAsync).AllowAnonymous().CacheOutput("public-settings");
        endpoints.MapGet("/api/v1/storefront/layout/preview", GetPreviewLayoutAsync).RequireAuthorization();
        endpoints.MapGet("/api/v1/storefront/checkout-quote", QuoteCheckoutAsync).AllowAnonymous();
        endpoints.MapGet("/api/v1/storefront/shipping-rates", GetShippingRatesAsync).AllowAnonymous().CacheOutput("public-settings");

        var customizer = endpoints.MapGroup("/api/v1/admin/storefront/customizer");
        customizer.MapGet("", GetAdminCustomizerAsync).RequirePermission(SettingsPermission);
        customizer.MapPut("/draft", SaveCustomizerDraftAsync).RequirePermission(SettingsPermission);
        customizer.MapPost("/draft/discard", DiscardCustomizerDraftAsync).RequirePermission(SettingsPermission);
        customizer.MapPost("/publish", PublishCustomizerAsync).RequirePermission(SettingsPermission);
        customizer.MapPost("/rollback", RollbackCustomizerAsync).RequirePermission(SettingsPermission);

        var settings = endpoints.MapGroup("/api/v1/admin/storefront/settings");
        settings.MapGet("", GetAdminSettingsAsync).RequirePermission(SettingsPermission);
        MapSection<StoreInfoSettings>(settings);
        MapSection<ContactLinkSettings>(settings);
        MapSection<ShippingSettings>(settings);
        MapSection<PaymentSettings>(settings, requireStepUp: true);
        MapSection<WatermarkSettings>(settings);
        MapSection<StoreControlSettings>(settings, requireStepUp: true);
        MapSection<WhatsAppTemplateSettings>(settings);
        MapSection<ReviewSettings>(settings);
        MapSection<LanguageSettings>(settings);
        MapSection<InvoiceSettings>(settings);
        MapSection<LeadSourceSettings>(settings);
        MapSection<SalesSettings>(settings, requireStepUp: true);
        MapSection<WarrantyOptionSettings>(settings);
        MapSection<BackupSettings>(settings, permission: "System.ManageBackups", requireStepUp: true);
        settings.MapPut("/logos/{kind}", SetLogoAsync).RequirePermission(SettingsPermission);
        settings.MapDelete("/logos/{kind}", RemoveLogoAsync).RequirePermission(SettingsPermission);
        settings.MapPost("/watermark/reapply", ReapplyWatermark).RequirePermission(SettingsPermission);

        return endpoints;
    }

    private const string SettingsPermission = "System.StoreSettings";

    private static void MapSection<T>(RouteGroupBuilder group, string permission = SettingsPermission, bool requireStepUp = false) where T : class, IStoreSettingsSection<T>
    {
        // Passed as a plain Delegate so the compile-time endpoint generators skip the open generic handler
        // (they cannot emit code for T); the runtime binder handles each closed section type.
        Delegate handler = UpdateSectionAsync<T>;
        var route = group.MapPut("/" + T.Key, handler).RequirePermission(permission);
        if (requireStepUp) route.RequireStepUp();
    }

    private static async Task<Ok<StoreSettingsPublicView>> GetPublicSettingsAsync(
        HttpContext context,
        StoreSettingsService settings,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-cache";
        return TypedResults.Ok(await settings.GetPublicAsync(cancellationToken));
    }

    private static async Task<Ok<StorefrontLayoutPublicView>> GetPublicLayoutAsync(
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-cache";
        return TypedResults.Ok(await customizer.GetPublicAsync(previewDraft: false, cancellationToken));
    }

    private static async Task<Results<Ok<StorefrontLayoutPublicView>, ForbidHttpResult>> GetPreviewLayoutAsync(
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!context.HasPermission(SettingsPermission) && !context.HasPermission("Storefront.PreviewMaintenance"))
            return TypedResults.Forbid();
        return TypedResults.Ok(await customizer.GetPublicAsync(previewDraft: true, cancellationToken));
    }

    private static async Task<Ok<StorefrontCustomizerAdminView>> GetAdminCustomizerAsync(
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await customizer.GetAdminAsync(cancellationToken));
    }

    private static async Task<Ok<StorefrontCustomizerAdminView>> SaveCustomizerDraftAsync(
        StorefrontLayoutDraftRequest request,
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await customizer.SaveDraftAsync(request.Config, request.RowVersion, actorId, cancellationToken));
    }

    private static async Task<Ok<StorefrontCustomizerAdminView>> DiscardCustomizerDraftAsync(
        StorefrontLayoutDiscardRequest request,
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await customizer.DiscardDraftAsync(request.RowVersion, actorId, cancellationToken));
    }

    private static async Task<Ok<StorefrontCustomizerAdminView>> PublishCustomizerAsync(
        StorefrontLayoutPublishRequest request,
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await customizer.PublishAsync(request.Config, request.Note, request.RowVersion, actorId, cancellationToken));
    }

    private static async Task<Ok<StorefrontCustomizerAdminView>> RollbackCustomizerAsync(
        StorefrontLayoutRollbackRequest request,
        HttpContext context,
        StorefrontCustomizerService customizer,
        CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await customizer.RollbackAsync(request.TargetVersion, request.RowVersion, actorId, cancellationToken));
    }

    private static async Task<Ok<CheckoutQuoteView>> QuoteCheckoutAsync(
        StoreSettingsService settings,
        CancellationToken cancellationToken,
        string? governorate = null,
        decimal subtotal = 0,
        bool pickup = false) =>
        TypedResults.Ok(await settings.QuoteCheckoutAsync(governorate, subtotal, pickup, cancellationToken));

    private static async Task<Ok<ShippingRatesView>> GetShippingRatesAsync(StoreSettingsService settings, CancellationToken cancellationToken) =>
        TypedResults.Ok(await settings.GetShippingRatesAsync(cancellationToken));

    private static async Task<Ok<StoreSettingsAdminView>> GetAdminSettingsAsync(
        HttpContext context,
        StoreSettingsService settings,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await settings.GetAdminAsync(cancellationToken));
    }

    /// <summary>The logo is stored under a new key every time; the previous file is deleted only after the row points at the new one.</summary>
    private static async Task<Ok<StoreSettingsAdminView>> SetLogoAsync(string kind, HttpContext context, StoreSettingsService settings,
        ICatalogMediaStorage storage, CatalogMediaOptions options, CancellationToken cancellationToken)
    {
        StoreLogoKind.Require(kind);
        var actorId = context.RequireUserId();
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, cancellationToken);
        var key = await storage.SaveSettingsLogoAsync(kind, upload, cancellationToken);
        StoreLogoChange change;
        try { change = await settings.SetLogoAsync(kind, key, actorId, cancellationToken); }
        catch { await storage.DeleteStorageKeyAsync(key, CancellationToken.None); throw; }
        return await FinishLogoChangeAsync(change, storage, cancellationToken);
    }

    private static async Task<Ok<StoreSettingsAdminView>> RemoveLogoAsync(string kind, HttpContext context, StoreSettingsService settings,
        ICatalogMediaStorage storage, CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return await FinishLogoChangeAsync(await settings.SetLogoAsync(kind, null, actorId, cancellationToken), storage, cancellationToken);
    }

    private static async Task<Ok<StoreSettingsAdminView>> FinishLogoChangeAsync(StoreLogoChange change, ICatalogMediaStorage storage,
        CancellationToken cancellationToken)
    {
        if (change.PreviousKey is not null)
            await storage.DeleteStorageKeyAsync(change.PreviousKey, cancellationToken);
        return TypedResults.Ok(change.Settings);
    }

    private static Accepted ReapplyWatermark(WatermarkReapplyJob job)
    {
        job.Signal();
        return TypedResults.Accepted((string?)null);
    }

    private static async Task<Ok<StoreSettingsAdminView>> UpdateSectionAsync<T>(
        StoreSettingsSectionUpdate<T> request,
        HttpContext context,
        StoreSettingsService settings,
        CancellationToken cancellationToken)
        where T : class, IStoreSettingsSection<T>
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await settings.UpdateSectionAsync(request.Value, request.RowVersion, actorId, cancellationToken));
    }
}

