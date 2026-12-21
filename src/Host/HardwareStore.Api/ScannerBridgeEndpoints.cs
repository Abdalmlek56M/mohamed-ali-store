using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

/// <summary>
/// Secure Phone-to-PC live barcode scanner endpoints.
/// Staff opens a short-lived pairing QR on the PC; the phone can ONLY push scanned serial strings into that session
/// (zero read/write access to store data, 256-bit CSPRNG token, 15-minute expiry, rate-limited).
/// </summary>
public static class ScannerBridgeEndpoints
{
    private static readonly string[] StaffScannerPermissions =
    [
        "Inventory.View",
        "Inventory.StockAdjust",
        "Purchasing.View",
        "Purchasing.CreateOrder",
        "Sales.CreatePOS",
        "Sales.ViewOrders",
        "Sales.ProcessReturn"
    ];

    public static IEndpointRouteBuilder MapScannerBridgeEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/v1/admin/scanner-sessions", CreateSessionAsync)
            .RequireAuthorization();
        endpoints.MapGet("/api/v1/admin/scanner-sessions/{token}/events", PollEventsAsync)
            .RequireAuthorization();
        endpoints.MapDelete("/api/v1/admin/scanner-sessions/{token}", CloseSessionAsync)
            .RequireAuthorization();

        endpoints.MapGet("/api/v1/scanner-sessions/{token}/status", GetMobileStatusAsync)
            .AllowAnonymous()
            .RequireRateLimiting(IdentityRateLimitPolicies.OrderTracking);
        endpoints.MapPost("/api/v1/scanner-sessions/{token}/push", PushMobileCodeAsync)
            .AllowAnonymous()
            .RequireRateLimiting(IdentityRateLimitPolicies.ScannerBridgePush);

        return endpoints;
    }

    private static bool CanUseStaffScanner(HttpContext context) =>
        StaffScannerPermissions.Any(context.HasPermission);

    private static Results<Ok<ScannerSessionView>, ForbidHttpResult> CreateSessionAsync(
        HttpContext context, ScannerBridgeService bridge)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!CanUseStaffScanner(context)) return TypedResults.Forbid();
        var userId = context.RequireUserId();
        return TypedResults.Ok(bridge.CreateSession(userId));
    }

    private static async Task<Results<Ok<ScannerEventsView>, ForbidHttpResult, NotFound>> PollEventsAsync(
        string token, int? sinceSeq, HttpContext context, ScannerBridgeService bridge, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!CanUseStaffScanner(context)) return TypedResults.Forbid();
        var userId = context.RequireUserId();
        var result = await bridge.PollEventsAsync(token, userId, sinceSeq ?? 0, ct);
        return result is null ? TypedResults.NotFound() : TypedResults.Ok(result);
    }

    private static Results<NoContent, ForbidHttpResult> CloseSessionAsync(
        string token, HttpContext context, ScannerBridgeService bridge)
    {
        if (!CanUseStaffScanner(context)) return TypedResults.Forbid();
        var userId = context.RequireUserId();
        bridge.CloseSession(token, userId);
        return TypedResults.NoContent();
    }

    private static Results<Ok<ScannerStatusView>, NotFound> GetMobileStatusAsync(
        string token, HttpContext context, ScannerBridgeService bridge)
    {
        context.Response.Headers.CacheControl = "no-store";
        var status = bridge.GetStatusAndMarkConnected(token);
        return status is null ? TypedResults.NotFound() : TypedResults.Ok(status);
    }

    private static Results<Ok<ScannerPushResult>, NotFound, BadRequest, Conflict> PushMobileCodeAsync(
        string token, ScannerPushRequest request, HttpContext context, ScannerBridgeService bridge)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64)
            return TypedResults.BadRequest();
        var outcome = bridge.PushCode(token, request.Code);
        return outcome.Status switch
        {
            ScannerPushStatus.Ok => TypedResults.Ok(outcome.Result!),
            ScannerPushStatus.InvalidCode => TypedResults.BadRequest(),
            ScannerPushStatus.CapacityReached => TypedResults.Conflict(),
            _ => TypedResults.NotFound()
        };
    }
}
