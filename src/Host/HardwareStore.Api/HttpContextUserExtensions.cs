using System.Security.Claims;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Identity.Authorization;

/// <summary>Reads the signed-in user from the request. The single place endpoints get the caller's id and permissions.</summary>
internal static class HttpContextUserExtensions
{
    public static bool CanPreviewStore(this HttpContext context) =>
        context.User.Identity?.IsAuthenticated == true && context.TryGetUserId(out _) &&
        (context.User.IsInRole("Owner") || context.HasPermission("Storefront.PreviewMaintenance"));

    /// <summary>The signed-in account id; false when the request is anonymous or the id claim is missing/invalid.</summary>
    public static bool TryGetUserId(this HttpContext context, out Guid userId) =>
        Guid.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out userId) && userId != Guid.Empty;

    /// <summary>The signed-in account id; throws <see cref="UnauthenticatedException"/> (401 ProblemDetails) when there is none.</summary>
    public static Guid RequireUserId(this HttpContext context) =>
        context.TryGetUserId(out var userId) ? userId : throw new UnauthenticatedException();

    /// <summary>True when the caller's session carries the permission (used to mask sensitive fields, not to authorize).</summary>
    public static bool HasPermission(this HttpContext context, string permission) =>
        context.User.Claims.Any(claim =>
            claim.Type == PermissionAuthorizationHandler.ClaimType &&
            string.Equals(claim.Value, permission, StringComparison.Ordinal));
}
