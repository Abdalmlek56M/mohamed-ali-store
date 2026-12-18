using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static class BannerEndpoints
{
    private const string ContentPermission = "System.StoreSettings";

    public static IEndpointRouteBuilder MapBannerEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/content/banners", GetPublicAsync).AllowAnonymous().CacheOutput("public-content");

        var admin = endpoints.MapGroup("/api/v1/admin/content/banners");
        admin.MapGet("", ListAdminAsync).RequirePermission(ContentPermission);
        admin.MapPost("", CreateAsync).RequirePermission(ContentPermission);
        admin.MapPut("/{id:guid}", UpdateAsync).RequirePermission(ContentPermission);
        admin.MapDelete("/{id:guid}", DeleteAsync).RequirePermission(ContentPermission);
        admin.MapPost("/reorder", ReorderAsync).RequirePermission(ContentPermission);
        admin.MapPut("/{id:guid}/image", UploadImageAsync).RequirePermission(ContentPermission);
        admin.MapDelete("/{id:guid}/image", RemoveImageAsync).RequirePermission(ContentPermission);
        admin.MapPut("/{id:guid}/mobile-image", UploadMobileImageAsync).RequirePermission(ContentPermission);
        admin.MapDelete("/{id:guid}/mobile-image", RemoveMobileImageAsync).RequirePermission(ContentPermission);
        return endpoints;
    }

    private static async Task<Ok<IReadOnlyList<StoreBannerView>>> GetPublicAsync(
        HttpContext context,
        BannerService banners,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-cache";
        return TypedResults.Ok(await banners.GetPublicAsync(cancellationToken));
    }

    private static async Task<Ok<IReadOnlyList<StoreBannerView>>> ListAdminAsync(
        HttpContext context,
        BannerService banners,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await banners.ListAdminAsync(cancellationToken));
    }

    private static async Task<Ok<StoreBannerView>> CreateAsync(
        StoreBannerInput request,
        BannerService banners,
        CancellationToken cancellationToken) =>
        TypedResults.Ok(await banners.CreateAsync(request, cancellationToken));

    private static async Task<Ok<StoreBannerView>> UpdateAsync(
        Guid id,
        StoreBannerUpdateRequest request,
        BannerService banners,
        CancellationToken cancellationToken) =>
        TypedResults.Ok(await banners.UpdateAsync(id, request, cancellationToken));

    private static async Task<NoContent> DeleteAsync(
        Guid id,
        BannerService banners,
        ICatalogMediaStorage storage,
        CancellationToken cancellationToken)
    {
        var deleted = await banners.DeleteAsync(id, cancellationToken);
        if (!string.IsNullOrWhiteSpace(deleted.DesktopImageKey))
            await storage.DeleteStorageKeyAsync(deleted.DesktopImageKey, cancellationToken);
        if (!string.IsNullOrWhiteSpace(deleted.MobileImageKey))
            await storage.DeleteStorageKeyAsync(deleted.MobileImageKey, cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<IReadOnlyList<StoreBannerView>>> ReorderAsync(
        StoreBannerReorderRequest request,
        BannerService banners,
        CancellationToken cancellationToken) =>
        TypedResults.Ok(await banners.ReorderAsync(request.OrderedIds ?? [], cancellationToken));

    private static async Task<Ok<StoreBannerView>> UploadImageAsync(
        Guid id,
        HttpContext context,
        BannerService banners,
        ICatalogMediaStorage storage,
        CatalogMediaOptions options,
        CancellationToken cancellationToken)
    {
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, cancellationToken);
        var key = await storage.SaveAssetImageAsync("banners", id, Guid.NewGuid(), upload, cancellationToken);
        BannerImageChange change;
        try { change = await banners.SetImageAsync(id, key, cancellationToken); }
        catch { await storage.DeleteStorageKeyAsync(key, CancellationToken.None); throw; }
        if (!string.IsNullOrWhiteSpace(change.PreviousKey))
            await storage.DeleteStorageKeyAsync(change.PreviousKey, cancellationToken);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> RemoveImageAsync(
        Guid id,
        BannerService banners,
        ICatalogMediaStorage storage,
        CancellationToken cancellationToken)
    {
        var change = await banners.SetImageAsync(id, null, cancellationToken);
        if (!string.IsNullOrWhiteSpace(change.PreviousKey))
            await storage.DeleteStorageKeyAsync(change.PreviousKey, cancellationToken);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> UploadMobileImageAsync(
        Guid id,
        HttpContext context,
        BannerService banners,
        ICatalogMediaStorage storage,
        CatalogMediaOptions options,
        CancellationToken cancellationToken)
    {
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, cancellationToken);
        var key = await storage.SaveAssetImageAsync("banners", id, Guid.NewGuid(), upload, cancellationToken);
        BannerImageChange change;
        try { change = await banners.SetMobileImageAsync(id, key, cancellationToken); }
        catch { await storage.DeleteStorageKeyAsync(key, CancellationToken.None); throw; }
        if (!string.IsNullOrWhiteSpace(change.PreviousKey))
            await storage.DeleteStorageKeyAsync(change.PreviousKey, cancellationToken);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> RemoveMobileImageAsync(
        Guid id,
        BannerService banners,
        ICatalogMediaStorage storage,
        CancellationToken cancellationToken)
    {
        var change = await banners.SetMobileImageAsync(id, null, cancellationToken);
        if (!string.IsNullOrWhiteSpace(change.PreviousKey))
            await storage.DeleteStorageKeyAsync(change.PreviousKey, cancellationToken);
        return TypedResults.Ok(change.Banner);
    }
}
