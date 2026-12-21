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
        endpoints.MapGet("/api/v1/content/banners", GetPublicAsync).AllowAnonymous();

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
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger,
        CancellationToken cancellationToken)
    {
        var deleted = await banners.DeleteAsync(id, cancellationToken);
        await DeleteUnusedImageAsync(deleted.DesktopImageKey, storage, referenceGuards, logger);
        if (!string.Equals(deleted.MobileImageKey, deleted.DesktopImageKey, StringComparison.Ordinal))
            await DeleteUnusedImageAsync(deleted.MobileImageKey, storage, referenceGuards, logger);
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
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger,
        CatalogMediaOptions options,
        CancellationToken cancellationToken)
    {
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, cancellationToken);
        var key = await storage.SaveAssetImageAsync("banners", id, Guid.NewGuid(), upload, cancellationToken);
        BannerImageChange change;
        try { change = await banners.SetImageAsync(id, key, cancellationToken); }
        catch
        {
            await DeleteUnusedImageAsync(key, storage, referenceGuards, logger);
            throw;
        }
        await DeleteUnusedImageAsync(change.PreviousKey, storage, referenceGuards, logger);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> RemoveImageAsync(
        Guid id,
        BannerService banners,
        ICatalogMediaStorage storage,
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger,
        CancellationToken cancellationToken)
    {
        var change = await banners.SetImageAsync(id, null, cancellationToken);
        await DeleteUnusedImageAsync(change.PreviousKey, storage, referenceGuards, logger);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> UploadMobileImageAsync(
        Guid id,
        HttpContext context,
        BannerService banners,
        ICatalogMediaStorage storage,
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger,
        CatalogMediaOptions options,
        CancellationToken cancellationToken)
    {
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, cancellationToken);
        var key = await storage.SaveAssetImageAsync("banners", id, Guid.NewGuid(), upload, cancellationToken);
        BannerImageChange change;
        try { change = await banners.SetMobileImageAsync(id, key, cancellationToken); }
        catch
        {
            await DeleteUnusedImageAsync(key, storage, referenceGuards, logger);
            throw;
        }
        await DeleteUnusedImageAsync(change.PreviousKey, storage, referenceGuards, logger);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task<Ok<StoreBannerView>> RemoveMobileImageAsync(
        Guid id,
        BannerService banners,
        ICatalogMediaStorage storage,
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger,
        CancellationToken cancellationToken)
    {
        var change = await banners.SetMobileImageAsync(id, null, cancellationToken);
        await DeleteUnusedImageAsync(change.PreviousKey, storage, referenceGuards, logger);
        return TypedResults.Ok(change.Banner);
    }

    private static async Task DeleteUnusedImageAsync(
        string? key,
        ICatalogMediaStorage storage,
        IEnumerable<IMediaReferenceGuard> referenceGuards,
        ILogger<Program> logger)
    {
        if (string.IsNullOrWhiteSpace(key)) return;

        try
        {
            foreach (var guard in referenceGuards)
                if ((await guard.FindReferencesAsync(key, CancellationToken.None)).Count > 0)
                    return;

            await storage.DeleteStorageKeyAsync(key, CancellationToken.None);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Unable to clean up banner image {StorageKey}", key);
        }
    }
}
