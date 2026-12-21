using HardwareStore.Modules.Identity.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

/// <summary>The owner data reset: <c>System.ResetData</c> plus a fresh email code. Always preceded by a backup.</summary>
public static class DataResetEndpoints
{
    public sealed record ResetRequest(IReadOnlyList<string>? Sections, string? Confirm);

    public static IEndpointRouteBuilder MapDataResetEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/admin/system/reset/dependencies", ReadDependenciesAsync).RequirePermission("System.ResetData");
        endpoints.MapPost("/api/v1/admin/system/reset", ResetAsync).RequirePermission("System.ResetData").RequireStepUp();
        return endpoints;
    }

    private static async Task<Ok<ResetDependencies>> ReadDependenciesAsync(DataResetDependencies dependencies, HttpContext context, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "private, no-store";
        return TypedResults.Ok(await dependencies.ReadAsync(ct));
    }

    private static async Task<Ok<DataResetResult>> ResetAsync(ResetRequest request, HttpContext context, DataResetService reset, CancellationToken cancellationToken)
    {
        var actorId = context.RequireUserId();
        return TypedResults.Ok(await reset.ResetAsync(request.Sections, request.Confirm, actorId, cancellationToken));
    }
}
