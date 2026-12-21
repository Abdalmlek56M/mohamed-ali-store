using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static class ReviewEndpoints
{
    public static IEndpointRouteBuilder MapReviewEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/catalog/products/{productId:guid}/reviews", GetProductReviewsAsync)
            .AllowAnonymous();
        endpoints.MapGet("/api/v1/content/store-reviews", GetStoreReviewsAsync).AllowAnonymous();

        var mine = endpoints.MapGroup("/api/v1/reviews").RequireAuthorization();
        mine.MapGet("/mine", GetMineAsync);
        mine.MapPut("/products/{productId:guid}", UpsertProductAsync).RequireRateLimiting(IdentityRateLimitPolicies.ReviewWrite);
        mine.MapDelete("/products/{productId:guid}", DeleteProductAsync).RequireRateLimiting(IdentityRateLimitPolicies.ReviewWrite);
        mine.MapPut("/store", UpsertStoreAsync).RequireRateLimiting(IdentityRateLimitPolicies.ReviewWrite);
        mine.MapDelete("/store", DeleteStoreAsync).RequireRateLimiting(IdentityRateLimitPolicies.ReviewWrite);

        var admin = endpoints.MapGroup("/api/v1/admin/reviews");
        admin.MapGet("", ListAdminAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/{type}/{id:guid}/moderate", ModerateAsync)
            .RequirePermission("Catalog.ManageProducts");
        return endpoints;
    }

    private static async Task<Ok<PublicProductReviews>> GetProductReviewsAsync(
        Guid productId,
        HttpContext context,
        StoreSettingsService settings,
        ReviewService reviews,
        IdentityProfileService profiles,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        var enabled = await ReviewsEnabledAsync(settings, cancellationToken);
        var response = await reviews.GetProductReviewsAsync(productId, enabled, cancellationToken);
        if (response.Items.Count == 0)
            return TypedResults.Ok(new PublicProductReviews(response.Aggregate, []));
        var authors = await profiles.GetAuthorsAsync(response.Items.Select(item => item.UserAccountId), cancellationToken);
        return TypedResults.Ok(new PublicProductReviews(response.Aggregate, response.Items.Select(item =>
        {
            authors.TryGetValue(item.UserAccountId, out var author);
            return new PublicProductReview(item.Id, item.ProductId, item.Rating, item.Title, item.Body,
                author?.Name ?? "Mohamed Ali customer", item.ShowAvatar ? author?.AvatarStorageKey : null, item.CreatedAtUtc);
        }).ToList()));
    }

    private static async Task<Ok<PublicStoreReviews>> GetStoreReviewsAsync(
        HttpContext context,
        StoreSettingsService settings,
        ReviewService reviews,
        IdentityProfileService profiles,
        CancellationToken cancellationToken)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!await ReviewsEnabledAsync(settings, cancellationToken))
            return TypedResults.Ok(new PublicStoreReviews(ReviewAggregate.Empty, []));
        var response = await reviews.GetStoreReviewsAsync(cancellationToken);
        if (response.Items.Count == 0)
            return TypedResults.Ok(new PublicStoreReviews(response.Aggregate, []));
        var authors = await profiles.GetAuthorsAsync(response.Items.Select(item => item.UserAccountId), cancellationToken);
        return TypedResults.Ok(new PublicStoreReviews(response.Aggregate, response.Items.Select(item =>
        {
            authors.TryGetValue(item.UserAccountId, out var author);
            return new PublicStoreReview(item.Id, item.Rating, item.Body, author?.Name ?? "Mohamed Ali customer",
                item.ShowAvatar ? author?.AvatarStorageKey : null, item.CreatedAtUtc);
        }).ToList()));
    }

    private static async Task<Ok<MyReviewsResponse>> GetMineAsync(
        HttpContext context,
        ReviewService reviews,
        CancellationToken cancellationToken)
    {
        var accountId = context.RequireUserId();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await reviews.GetMineAsync(accountId, cancellationToken));
    }

    private static async Task<Ok<ProductReviewView>> UpsertProductAsync(
        Guid productId,
        ReviewInput request,
        HttpContext context,
        StoreSettingsService settings,
        ReviewService reviews,
        CancellationToken cancellationToken)
    {
        var accountId = context.RequireUserId();
        await RequireReviewsEnabledAsync(settings, cancellationToken);
        return TypedResults.Ok(await reviews.UpsertProductReviewAsync(accountId, productId, request, cancellationToken));
    }

    private static async Task<NoContent> DeleteProductAsync(
        Guid productId,
        HttpContext context,
        ReviewService reviews,
        CancellationToken cancellationToken)
    {
        var accountId = context.RequireUserId();
        await reviews.DeleteProductReviewAsync(accountId, productId, cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<StoreReviewView>> UpsertStoreAsync(
        ReviewInput request,
        HttpContext context,
        StoreSettingsService settings,
        ReviewService reviews,
        CancellationToken cancellationToken)
    {
        var accountId = context.RequireUserId();
        await RequireReviewsEnabledAsync(settings, cancellationToken);
        return TypedResults.Ok(await reviews.UpsertStoreReviewAsync(accountId, request, cancellationToken));
    }

    private static async Task RequireReviewsEnabledAsync(StoreSettingsService settings, CancellationToken cancellationToken)
    {
        if (!await ReviewsEnabledAsync(settings, cancellationToken))
            throw new ReviewException(403, "Reviews are disabled.");
    }

    private static async Task<bool> ReviewsEnabledAsync(StoreSettingsService settings, CancellationToken cancellationToken) =>
        ReviewSettings.AvailableForLaunch && (await settings.GetPublicAsync(cancellationToken)).Reviews.Enabled;

    private static async Task<NoContent> DeleteStoreAsync(
        HttpContext context,
        ReviewService reviews,
        CancellationToken cancellationToken)
    {
        var accountId = context.RequireUserId();
        await reviews.DeleteStoreReviewAsync(accountId, cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<PagedResult<AdminReviewView>>> ListAdminAsync(
        ReviewService reviews,
        CancellationToken cancellationToken,
        string? type = null,
        string? status = null,
        int page = 1,
        int pageSize = 25)
    {
        if (status is not null && status is not ("Pending" or "Published" or "Rejected" or "Hidden"))
            throw new ApiProblemException(StatusCodes.Status400BadRequest, "Unsupported review status filter.");
        if (type is not null && type is not ("Product" or "Store"))
            throw new ApiProblemException(StatusCodes.Status400BadRequest, "Unsupported review type filter.");
        return TypedResults.Ok(await reviews.ListAdminAsync(type, status, page, pageSize, cancellationToken));
    }

    private static async Task<Ok<AdminReviewView>> ModerateAsync(
        string type,
        Guid id,
        ModerationRequest request,
        HttpContext context,
        StoreSettingsService settings,
        ReviewService reviews,
        NotificationService notifications,
        CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        if (request.Action?.Trim() == "Publish")
            await RequireReviewsEnabledAsync(settings, cancellationToken);
        var result = await reviews.ModerateAsync(type, id, request, actorId, cancellationToken);
        var titleKey = result.Status switch
        {
            ReviewStatus.Published => "notifications.reviewPublished",
            ReviewStatus.Rejected => "notifications.reviewRejected",
            ReviewStatus.Hidden => "notifications.reviewHidden",
            _ => "notifications.reviewUpdated"
        };
        await notifications.PublishAsync(
            result.UserAccountId,
            "ReviewModeration",
            titleKey,
            "notifications.reviewBody",
            "/account/reviews",
            cancellationToken);
        return TypedResults.Ok(result);
    }
}

public sealed record PublicProductReview(Guid Id, Guid ProductId, int Rating, string? Title, string Body, string AuthorName,
    string? AuthorAvatarStorageKey, DateTimeOffset CreatedAtUtc);
public sealed record PublicProductReviews(ReviewAggregate Aggregate, IReadOnlyList<PublicProductReview> Items);
public sealed record PublicStoreReview(Guid Id, int Rating, string Body, string AuthorName, string? AuthorAvatarStorageKey,
    DateTimeOffset CreatedAtUtc);
public sealed record PublicStoreReviews(ReviewAggregate Aggregate, IReadOnlyList<PublicStoreReview> Items);
