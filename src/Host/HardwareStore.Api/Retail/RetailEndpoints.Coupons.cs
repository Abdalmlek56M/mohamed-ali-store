using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    /// <summary>Revenue and discount per code are money figures: only with the reports permission.</summary>
    private static async Task<Ok<IReadOnlyList<CouponView>>> ListCouponsAsync(HttpContext context, CouponService coupons, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coupons.ListAsync(context.HasPermission("Finance.ViewReports"), ct));
    }

    private static async Task<Ok<CouponView>> CreateCouponAsync(CouponInput request, HttpContext context, CouponService coupons, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coupons.CreateAsync(request, ct, context.HasPermission("Finance.ViewReports")));
    }

    private static async Task<Ok<CouponView>> UpdateCouponAsync(Guid id, CouponInput request, HttpContext context, CouponService coupons, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coupons.UpdateAsync(id, request, ct, context.HasPermission("Finance.ViewReports")));
    }

    private static async Task<NoContent> DeleteCouponAsync(Guid id, CouponService coupons, CancellationToken ct)
    {
        await coupons.DeleteAsync(id, ct);
        return TypedResults.NoContent();
    }

    /// <summary>Checkout and POS "apply code" (rate limited, so codes cannot be guessed in bulk). Never uses a staff/cashier account as customer identity when Channel == Store.</summary>
    private static async Task<Ok<CouponCheckView>> CheckCouponAsync(CouponCheckRequest request, HttpContext context, CouponService coupons, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        var isStoreChannel = string.Equals(request.Channel?.Trim(), OrderChannel.Store, StringComparison.OrdinalIgnoreCase);
        Guid? customerAccountId = !isStoreChannel && context.TryGetUserId(out var accountId) ? accountId : null;
        return TypedResults.Ok(await coupons.CheckAsync(request, ct, customerAccountId));
    }
}
