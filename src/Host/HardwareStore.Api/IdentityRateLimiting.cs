using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.RateLimiting;
using HardwareStore.Modules.Auditing;
using Microsoft.AspNetCore.RateLimiting;

public static class IdentityRateLimitPolicies
{
    public const string EmailChange = "identity-email-change";
    public const string EmailChangeConfirm = "identity-email-change-confirm";
    public const string EmailCodeRequest = "identity-email-code-request";
    public const string StepUpRequest = "identity-step-up-request";
    public const string EmailCodeVerify = "identity-email-code-verify";
    public const string CustomerRequest = "customer-request";
    public const string RequestPhoto = "request-photo";
    public const string CatalogSuggest = "catalog-suggest";
    public const string Checkout = "order-checkout";
    public const string OrderTracking = "order-tracking";
    public const string WarrantyLookup = "warranty-lookup";
    public const string CouponCheck = "coupon-check";
    public const string BuilderSave = "builder-save";
    public const string BuilderReaction = "builder-reaction";
    public const string BuilderView = "builder-view";
    public const string BuilderCompute = "builder-compute";
    public const string ReviewWrite = "review-write";
    public const string ArticleView = "article-view";
    public const string ScannerBridgePush = "scanner-bridge-push";
}

public static class IdentityRateLimiting
{
    private static bool ShouldAuditRejection(
        ConcurrentDictionary<string, DateTimeOffset> lastAuditByPartition,
        string ip,
        string policyName,
        TimeProvider timeProvider)
    {
        var now = timeProvider.GetUtcNow();
        var key = $"{policyName}:{ip}";
        if (lastAuditByPartition.TryGetValue(key, out var last) && now - last < TimeSpan.FromMinutes(1))
            return false;
        if (lastAuditByPartition.Count > 4096) lastAuditByPartition.Clear();
        lastAuditByPartition[key] = now;
        return true;
    }

    public static IServiceCollection AddIdentityRateLimiting(this IServiceCollection services)
    {
        var lastAuditByPartition = new ConcurrentDictionary<string, DateTimeOffset>();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.EmailChange, 10, TimeSpan.FromHours(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.EmailChangeConfirm, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.EmailCodeRequest, 10, TimeSpan.FromHours(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.StepUpRequest, 60, TimeSpan.FromHours(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.EmailCodeVerify, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.CustomerRequest, 5, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.RequestPhoto, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.CatalogSuggest, 120, TimeSpan.FromMinutes(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.Checkout, 10, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.OrderTracking, 60, TimeSpan.FromMinutes(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.WarrantyLookup, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.CouponCheck, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.BuilderSave, 20, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.BuilderReaction, 60, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.BuilderView, 120, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.BuilderCompute, 120, TimeSpan.FromMinutes(1));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.ReviewWrite, 15, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.ArticleView, 60, TimeSpan.FromMinutes(10));
            AddFixedWindowPolicy(options, IdentityRateLimitPolicies.ScannerBridgePush, 120, TimeSpan.FromMinutes(1));

            options.OnRejected = async (rejection, cancellationToken) =>
            {
                var context = rejection.HttpContext;
                var policyName = context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName
                    ?? "identity";
                context.Response.Headers.RetryAfter = RetryAfterSeconds(policyName);

                var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
                var timeProvider = context.RequestServices.GetRequiredService<TimeProvider>();
                if (!ShouldAuditRejection(lastAuditByPartition, ip, policyName, timeProvider))
                    return;

                var auditWriter = context.RequestServices.GetRequiredService<ISecurityAuditWriter>();
                try
                {
                    await auditWriter.WriteAsync(new SecurityAuditEntry(
                        EventType(policyName),
                        "Rejected",
                        "Anonymous",
                        CorrelationId: context.TraceIdentifier,
                        SafeMetadata: JsonSerializer.Serialize(new { reason = "IpRateLimit" })),
                        cancellationToken);
                }
                catch (Exception exception)
                {
                    context.RequestServices.GetRequiredService<ILoggerFactory>()
                        .CreateLogger("Identity.RateLimiting")
                        .LogError(exception, "Unable to persist rate-limit audit event.");
                }
            };
        });
        return services;
    }

    private static void AddFixedWindowPolicy(
        RateLimiterOptions options,
        string policyName,
        int permitLimit,
        TimeSpan window)
    {
        options.AddPolicy(policyName, context =>
            RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = permitLimit,
                    Window = window,
                    QueueLimit = 0,
                    AutoReplenishment = true
                }));
    }

    private static string RetryAfterSeconds(string policyName) => policyName switch
    {
        IdentityRateLimitPolicies.EmailChangeConfirm or IdentityRateLimitPolicies.EmailCodeVerify => "600",
        IdentityRateLimitPolicies.CatalogSuggest or IdentityRateLimitPolicies.OrderTracking
            or IdentityRateLimitPolicies.BuilderCompute or IdentityRateLimitPolicies.ScannerBridgePush => "60",
        IdentityRateLimitPolicies.Checkout or IdentityRateLimitPolicies.WarrantyLookup or IdentityRateLimitPolicies.CouponCheck
            or IdentityRateLimitPolicies.BuilderSave or IdentityRateLimitPolicies.BuilderReaction or IdentityRateLimitPolicies.BuilderView
            or IdentityRateLimitPolicies.ReviewWrite or IdentityRateLimitPolicies.ArticleView or IdentityRateLimitPolicies.RequestPhoto
            or IdentityRateLimitPolicies.CustomerRequest => "600",
        _ => "3600"
    };

    private static string EventType(string policyName) => policyName switch
    {
        IdentityRateLimitPolicies.EmailChange => "Identity.EmailChange.RateLimited",
        IdentityRateLimitPolicies.EmailChangeConfirm => "Identity.EmailChange.Confirm.RateLimited",
        IdentityRateLimitPolicies.EmailCodeRequest => "Identity.EmailCode.Request.RateLimited",
        IdentityRateLimitPolicies.StepUpRequest => "Identity.StepUp.Request.RateLimited",
        IdentityRateLimitPolicies.EmailCodeVerify => "Identity.EmailCode.Verify.RateLimited",
        IdentityRateLimitPolicies.CustomerRequest => "Request.Submit.RateLimited",
        IdentityRateLimitPolicies.RequestPhoto => "Request.Photo.RateLimited",
        IdentityRateLimitPolicies.CatalogSuggest => "Catalog.Search.RateLimited",
        IdentityRateLimitPolicies.Checkout => "Sales.Checkout.RateLimited",
        IdentityRateLimitPolicies.WarrantyLookup => "Sales.WarrantyLookup.RateLimited",
        IdentityRateLimitPolicies.CouponCheck => "Sales.CouponCheck.RateLimited",
        IdentityRateLimitPolicies.BuilderSave => "Builder.Save.RateLimited",
        IdentityRateLimitPolicies.BuilderReaction => "Builder.Reaction.RateLimited",
        IdentityRateLimitPolicies.BuilderView => "Builder.View.RateLimited",
        IdentityRateLimitPolicies.BuilderCompute => "Builder.Compute.RateLimited",
        IdentityRateLimitPolicies.ReviewWrite => "Review.Write.RateLimited",
        IdentityRateLimitPolicies.ArticleView => "Content.ArticleView.RateLimited",
        IdentityRateLimitPolicies.OrderTracking => "Sales.Tracking.RateLimited",
        IdentityRateLimitPolicies.ScannerBridgePush => "Scanner.BridgePush.RateLimited",
        _ => "Identity.RateLimited"
    };
}
