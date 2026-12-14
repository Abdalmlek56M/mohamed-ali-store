using System.Security.Claims;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity.Authentication;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http.HttpResults;

/// <summary>Sign-in with a 6-digit email code (X-Login): request a code, then enter it.</summary>
public static class EmailCodeSignInEndpoints
{
    public static IEndpointRouteBuilder MapEmailCodeSignInEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/identity/email-code").AllowAnonymous();
        group.MapPost("/request", RequestAsync)
            .RequireRateLimiting(IdentityRateLimitPolicies.EmailCodeRequest);
        group.MapPost("/verify", VerifyAsync)
            .RequireRateLimiting(IdentityRateLimitPolicies.EmailCodeVerify);
        return endpoints;
    }

    private static async Task<Accepted<EmailCodeTicketView>> RequestAsync(
        EmailCodeRequest request,
        EmailCodeSignInService signIn,
        TimeProvider timeProvider,
        HttpContext context,
        CancellationToken cancellationToken)
    {
        IdentityHttp.NoStore(context);
        var ticket = await signIn.RequestAsync(request.Email, cancellationToken, OrderEmails.RequestLanguage(context));
        return TypedResults.Accepted((string?)null, EmailCodeTicketView.From(ticket, timeProvider));
    }

    private static async Task<Ok<SignInResponse>> VerifyAsync(
        EmailCodeVerifyRequest request,
        EmailCodeSignInService signIn,
        ISecurityAuditWriter auditWriter,
        HttpContext context,
        CancellationToken cancellationToken)
    {
        IdentityHttp.NoStore(context);
        var result = await signIn.VerifyAsync(request.Email, request.Code, cancellationToken);
        if (result.Status != EmailCodeSignInStatus.SignedIn)
        {
            await auditWriter.WriteAsync(new SecurityAuditEntry(
                "Identity.Login.Failed", "Rejected", "Anonymous",
                SubjectUserAccountId: result.UserAccountId,
                CorrelationId: context.TraceIdentifier,
                SafeMetadata: JsonSerializer.Serialize(new { method = "EmailCode", reason = result.AuditReason })),
                cancellationToken);
            throw result.Status == EmailCodeSignInStatus.InvalidCode
                ? new UnauthenticatedException("The code is wrong or expired.",
                    new Dictionary<string, object?> { ["attemptsLeft"] = result.AttemptsLeft })
                : new UnauthenticatedException("Sign-in is unavailable for this account.");
        }

        await IdentitySignIn.CompleteAsync(context, result.Principal!, result.UserAccountId!.Value,
            request.RememberDevice, "EmailCode", auditWriter, cancellationToken);
        return TypedResults.Ok(SignInResponse.Full(result.IsNewAccount));
    }

    public sealed record EmailCodeRequest(string? Email);
    public sealed record EmailCodeVerifyRequest(string? Email, string? Code, bool RememberDevice);
}

/// <summary>Body of a successful sign-in (email code or Google): the cookie session is a full one.</summary>
public sealed record SignInResponse(string SessionScope, bool IsNewAccount)
{
    public static SignInResponse Full(bool isNewAccount) => new("Full", isNewAccount);
}

/// <summary>Seconds until the code expires and until "resend" is allowed (the UI's countdown).</summary>
public sealed record EmailCodeTicketView(int ExpiresInSeconds, int ResendAfterSeconds)
{
    public static EmailCodeTicketView From(EmailCodeTicket ticket, TimeProvider timeProvider)
    {
        var now = timeProvider.GetUtcNow();
        return new EmailCodeTicketView(
            Math.Max(0, (int)Math.Ceiling((ticket.ExpiresAtUtc - now).TotalSeconds)),
            Math.Max(0, (int)Math.Ceiling((ticket.ResendAvailableAtUtc - now).TotalSeconds)));
    }
}

/// <summary>The one way a verified sign-in (email code or Google) becomes a cookie session.</summary>
public static class IdentitySignIn
{
    /// <summary>
    /// The success audit is written first: if it fails, no session is created. "Remember this device"
    /// makes the cookie persistent; otherwise it ends with the browser session (and within 12 hours).
    /// A sign-in from a browser the account has not used before emails the owner (if they kept that on).
    /// </summary>
    public static async Task CompleteAsync(
        HttpContext context,
        ClaimsPrincipal principal,
        Guid accountId,
        bool rememberDevice,
        string method,
        ISecurityAuditWriter auditWriter,
        CancellationToken cancellationToken)
    {
        await auditWriter.WriteAsync(new SecurityAuditEntry(
            "Identity.Login.Succeeded", "Succeeded", "User",
            ActorUserAccountId: accountId,
            SubjectUserAccountId: accountId,
            CorrelationId: context.TraceIdentifier,
            SafeMetadata: JsonSerializer.Serialize(new { method, rememberDevice, sessionScope = "Full" })),
            cancellationToken);
        await context.RequestServices.GetRequiredService<NewDeviceSignInAlerts>()
            .NotifyIfNewDeviceAsync(accountId, context.Request.Headers.UserAgent.ToString(), cancellationToken, OrderEmails.RequestLanguage(context));
        await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal,
            new AuthenticationProperties { IsPersistent = rememberDevice });
    }
}
