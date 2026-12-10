using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

/// <summary>What is connected to this store: Google sign-in, the real email sender and the backup folders.</summary>
/// <param name="GoogleSignIn">The API has a Google client id (the sign-in button also needs it at web build time).</param>
/// <param name="Email">Codes go out through a real mail server (not the development in-memory sender).</param>
/// <param name="BackupDestinations">How many folders each backup is copied to (0 = backups are off).</param>
public sealed record SystemConnections(bool GoogleSignIn, bool Email, int BackupDestinations);

/// <summary>The "connections" card of the System page (<c>System.ManageBackups</c>): read-only, no secrets, only on or off.</summary>
public static class ConnectionsEndpoints
{
    public static IEndpointRouteBuilder MapConnectionsEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/admin/system/connections", GetAsync).RequirePermission("System.ManageBackups");
        return endpoints;
    }

    private static Ok<SystemConnections> GetAsync(HttpContext context, GoogleSignInOptions google, IEmailProvider email, BackupOptions backups)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(new SystemConnections(google.Enabled, email is SmtpEmailProvider, backups.Destinations.Count));
    }
}
