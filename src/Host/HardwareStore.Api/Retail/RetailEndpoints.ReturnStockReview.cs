using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private static async Task<Ok<PagedResult<ReturnStockReviewEntry>>> ListReturnStockReviewAsync(HttpContext context,
        ReturnStockReviewService reviews, CancellationToken ct, int page = 1, int pageSize = 50)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await reviews.ListAsync(page, pageSize, ct));
    }

    private static async Task<Ok<ReturnRelistOptions>> GetReturnRelistOptionsAsync(Guid id, HttpContext context,
        ReturnStockReviewService reviews, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await reviews.GetOptionsAsync(id, ct));
    }

    private static async Task<Ok<ReturnRelistResult>> RelistReturnAsync(Guid id, ReturnRelistRequest request, HttpContext context,
        ReturnStockReviewService reviews, CancellationToken ct) =>
        TypedResults.Ok(await reviews.RelistAsync(id, request, context.RequireUserId(), ct));
}
