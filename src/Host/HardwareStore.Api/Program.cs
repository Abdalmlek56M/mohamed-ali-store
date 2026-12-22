using System.Net;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Persistence;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Inventory;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http.HttpResults;
using HardwareStore.Modules.Auditing;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Serilog;
using Serilog.Events;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(kestrel =>
{
    kestrel.AddServerHeader = false;
    kestrel.Limits.MaxRequestBodySize = 15 * 1024 * 1024;
});
// Error tracking (Sentry) only when a DSN is configured (production compose); options come from the "Sentry" section.
if (!string.IsNullOrWhiteSpace(builder.Configuration["Sentry:Dsn"]))
    builder.WebHost.UseSentry(options =>
    {
        options.TracesSampleRate = 0;
        options.SendDefaultPii = false;
        // Business failures (AppException → 4xx ProblemDetails) are expected answers, not bugs; only real faults reach Sentry.
        options.SetBeforeSend(sentryEvent => sentryEvent.Exception is HardwareStore.Common.Domain.AppException ? null : sentryEvent);
    });

// Successful commands are verbose on catalog reads. Keep warnings and failures in every environment.
var traceSql = builder.Environment.IsDevelopment() && builder.Configuration.GetValue<bool>("Logging:TraceSql");
builder.Host.UseSerilog((_, _, configuration) => configuration
    .MinimumLevel.Information()
    .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
    .MinimumLevel.Override("Microsoft.EntityFrameworkCore.Database.Command",
        traceSql ? LogEventLevel.Information : LogEventLevel.Warning)
    .Enrich.FromLogContext()
    .WriteTo.Console());

// Every problem response (business errors, validation, unhandled faults, empty 401/403/404 bodies) passes through here: an Arabic caller gets Arabic text.
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
});
builder.Services.AddProblemDetails(options => options.CustomizeProblemDetails = context => ApiErrorCatalog.Localize(context.HttpContext, context.ProblemDetails));
builder.Services.AddApiContract();
builder.Services.AddSingleton<StoreChanges>();
builder.Services.AddSingleton<StoreReadCache>();
builder.Services.AddOutputCache(options =>
{
    options.SizeLimit = 48 * 1024 * 1024;
    options.MaximumBodySize = 512 * 1024;
    static bool IsAnonymousPublic(Microsoft.AspNetCore.OutputCaching.OutputCacheContext context) =>
        !context.HttpContext.Request.Headers.ContainsKey("Cookie") &&
        context.HttpContext.User.Identity?.IsAuthenticated != true;
    options.AddPolicy("public-catalog", policy => policy
        .With(IsAnonymousPublic)
        .SetVaryByQuery("*")
        .VaryByValue(context => new KeyValuePair<string, string>("revision",
            context.RequestServices.GetRequiredService<StoreChanges>().CatalogKey))
        .Expire(TimeSpan.FromSeconds(3)));
    options.AddPolicy("public-content", policy => policy
        .With(IsAnonymousPublic)
        .SetVaryByQuery("*")
        .VaryByValue(context => new KeyValuePair<string, string>("revision",
            context.RequestServices.GetRequiredService<StoreChanges>().ContentKey))
        .Expire(TimeSpan.FromSeconds(3)));
    options.AddPolicy("public-settings", policy => policy
        .With(IsAnonymousPublic)
        .SetVaryByQuery("*")
        .VaryByValue(context => new KeyValuePair<string, string>("revision",
            context.RequestServices.GetRequiredService<StoreChanges>().SettingsKey))
        .Expire(TimeSpan.FromSeconds(3)));
});
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<IAuditActor, HttpAuditActor>();
builder.Services.AddExceptionHandler<ProblemDetailsExceptionHandler>();
builder.Services.AddValidation();
builder.Services.AddPermissionAuthorization();
builder.Services.AddIdentityPersistence(builder.Configuration);
builder.Services.AddIdentityAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddIdentityAccounts(builder.Environment, builder.Configuration);
builder.Services.AddCatalogModule(builder.Configuration, builder.Environment.ContentRootPath);
builder.Services.AddPurchasingModule(builder.Configuration);
builder.Services.AddInventoryModule(builder.Configuration);
builder.Services.AddSingleton(new LegacyWarehousesOptions
{
    Enabled = builder.Configuration.GetValue("Features:LegacyWarehousesEnabled", false)
});
builder.Services.AddStorefrontModule(builder.Configuration);
builder.Services.AddPcBuilderModule(builder.Configuration);
builder.Services.AddRetailModule(builder.Configuration);
builder.Services.AddScoped<HardwareStore.Modules.Retail.IWarrantyPolicy, StoreWarrantyPolicy>();
builder.Services.AddSingleton(OrderLinks.FromConfiguration(builder.Configuration));
builder.Services.AddSingleton<IEmailBrandingProvider, StoreEmailBrandingProvider>();
builder.Services.AddHostedService<ReservationExpiryJob>();
builder.Services.AddHostedService<ScheduledChangesJob>();
builder.Services.AddHostedService<RecurringExpenseJob>();
builder.Services.AddHostedService<BackInStockJob>();
builder.Services.AddHostedService<BuildViewFlushJob>();
builder.Services.AddHostedService<TrashPurgeJob>();
builder.Services.AddHostedService<BackupJob>();
builder.Services.AddSingleton<WatermarkReapplyJob>();
builder.Services.AddHostedService(provider => provider.GetRequiredService<WatermarkReapplyJob>());
builder.Services.AddScoped<MediaWatermarkSource>();
builder.Services.AddScoped<WatermarkReapplyService>();
builder.Services.AddScoped<StockPhotoCopyService>();
builder.Services.AddScoped<HardwareStore.Modules.Catalog.IMediaReferenceGuard, RetailMediaReferenceGuard>();
builder.Services.AddScoped<HardwareStore.Modules.Catalog.IMediaReferenceGuard, StorefrontMediaReferenceGuard>();
builder.Services.AddScoped<HardwareStore.Modules.Catalog.IMediaReferenceGuard, IdentityMediaReferenceGuard>();
builder.Services.AddSecurityAuditPersistence(builder.Configuration);
var previewEnabled = builder.Environment.IsDevelopment() &&
                     builder.Configuration.GetValue("Preview:Enabled", false);
if (previewEnabled)
{
    builder.Services.AddSingleton(new PreviewOptions
    {
        Enabled = true,
        BootstrapKey = builder.Configuration["Preview:BootstrapKey"] ?? string.Empty,
        OwnerEmail = builder.Configuration["Preview:OwnerEmail"] ?? string.Empty,
        OwnerUsername = builder.Configuration["Preview:OwnerUsername"] ?? string.Empty,
        OwnerFullName = builder.Configuration["Preview:OwnerFullName"] ?? string.Empty,
        MigrationConnectionString = builder.Configuration.GetConnectionString("Migrations")
            ?? throw new InvalidOperationException(
                "ConnectionStrings:Migrations is required when Preview is enabled."),
        RuntimeConnectionString = builder.Configuration.GetConnectionString("Default") ?? string.Empty
    });
    builder.Services.AddScoped<PreviewInitializationService>();
}
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    options.KnownProxies.Clear();
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Add(IPAddress.Loopback);
    options.KnownProxies.Add(IPAddress.IPv6Loopback);

    foreach (var address in builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [])
    {
        if (!IPAddress.TryParse(address, out var proxyAddress))
            throw new InvalidOperationException($"ForwardedHeaders:KnownProxies contains an invalid IP address: '{address}'.");
        options.KnownProxies.Add(proxyAddress);
    }
});
builder.Services.AddIdentityRateLimiting();

var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");

builder.Services.AddDbContext<HardwareStoreDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddScoped<PurchaseReceiptService>();
builder.Services.AddScoped<PurchasePaymentService>();
builder.Services.AddScoped<PurchaseCommissionCoordinator>();
builder.Services.AddScoped<SupplierReturnCoordinator>();
builder.Services.AddScoped<BuildPartPurchaseService>();
builder.Services.AddScoped<SellerPersonLinkService>();
builder.Services.AddScoped<IPriceOptionSource, CatalogPriceOptionSource>();
builder.Services.AddScoped<IPriceLabelSource, StorePriceLabelSource>();
builder.Services.AddScoped<DashboardComposer>();
builder.Services.AddScoped<RequestPurchaseConversion>();
builder.Services.AddScoped<IStockModelDirectory, RetailStockModelDirectory>();
builder.Services.AddScoped<BackInStockNotifier>();
builder.Services.AddScoped<TrashAuditor>();
builder.Services.AddScoped<AuditLogService>();
builder.Services.AddScoped<TrashService>();
builder.Services.AddScoped<ExportRunner>();
builder.Services.AddSingleton(BackupOptions.FromConfiguration(builder.Configuration));
builder.Services.AddSingleton<BackupGate>();
builder.Services.AddSingleton<IDatabaseBackupTool, PostgresProcessBackupTool>();
builder.Services.AddScoped<BackupDestinations>();
builder.Services.AddScoped<RestoreDrill>();
builder.Services.AddScoped<BackupAuditor>();
builder.Services.AddScoped<BackupService>();
builder.Services.AddScoped<DataResetService>();
builder.Services.AddScoped<DataResetDependencies>();
builder.Services.AddScoped<CustomerProfileComposer>();
builder.Services.AddScoped<StaffProfileComposer>();
builder.Services.AddScoped<CustomerMergeOrchestrator>();
builder.Services.AddScoped<BuilderCatalogLoader>();
builder.Services.AddScoped<BuilderService>();
builder.Services.AddScoped<SavedBuildService>();
builder.Services.AddScoped<CommunityBuildService>();
builder.Services.AddScoped<BuildAuthors>();
builder.Services.AddSingleton<ScannerBridgeService>();
builder.Services.AddHealthChecks()
    .AddCheck("live", () => Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<DatabaseHealthCheck>("postgres", tags: ["ready"]);

var app = builder.Build();

app.Use(async (context, next) =>
{
    context.Response.Headers.TryAdd("X-Content-Type-Options", "nosniff");
    context.Response.Headers.TryAdd("X-Frame-Options", "DENY");
    context.Response.Headers.TryAdd("Referrer-Policy", "no-referrer");
    context.Response.Headers.TryAdd("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    // JSON and images only: nothing here may run scripts or be framed.
    context.Response.Headers.TryAdd("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    await next();
});

if (args.Contains("--migrate", StringComparer.Ordinal))
{
    Environment.ExitCode = await DatabaseMigrator.RunCommandAsync(app.Services);
    return;
}

if (args.Contains("--bootstrap-owner", StringComparer.Ordinal))
{
    Environment.ExitCode = await OwnerBootstrapCommand.RunAsync(app.Services);
    return;
}

if (args.Contains("--reapply-watermark", StringComparer.Ordinal))
{
    Environment.ExitCode = await WatermarkCliCommand.RunAsync(app.Services);
    return;
}

app.UseResponseCompression();
app.UseExceptionHandler();
// Empty-body errors (401/403/404/405/429 from auth, routing and rate limiting) get the same ProblemDetails body.
app.UseStatusCodePages();
app.UseForwardedHeaders();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseMiddleware<CsrfProtectionMiddleware>();
app.UseAuthorization();
app.UseOutputCache();
app.Use(async (context, next) =>
{
    var method = context.Request.Method;
    if (HttpMethods.IsPost(method) || HttpMethods.IsPut(method) || HttpMethods.IsDelete(method) || HttpMethods.IsPatch(method))
    {
        var areas = StoreChanges.Affected(context.Request.Path);
        if (areas != StoreChanges.Area.None)
        {
            context.Response.OnStarting(() =>
            {
                if (context.Response.StatusCode is >= 200 and < 300)
                    context.RequestServices.GetRequiredService<StoreChanges>().Publish(areas);
                return Task.CompletedTask;
            });
        }
    }
    await next(context);
});

app.MapGet("/api/v1/store/changes", (HttpContext context, StoreChanges changes, CancellationToken ct) =>
{
    context.Response.Headers["X-Accel-Buffering"] = "no";
    // ServerSentEvents sets Cache-Control during execution. Keep proxies from buffering compressed frames.
    context.Response.OnStarting(() =>
    {
        context.Response.Headers.CacheControl = "no-store, no-transform";
        return Task.CompletedTask;
    });
    var staffObserver = context.HasPermission("Sales.ViewOrders") ||
                        context.HasPermission("Finance.ViewReports") ||
                        context.HasPermission("Finance.ViewVaults") ||
                        context.HasPermission("Requests.View");
    return TypedResults.ServerSentEvents(changes.Listen(staffObserver, ct));
}).AllowAnonymous().Produces<string>(contentType: "text/event-stream");

app.MapGet("/api/v1/identity/antiforgery", Ok<AntiforgeryTokenResponse> (HttpContext context, Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery) =>
{
    var tokens = antiforgery.GetAndStoreTokens(context);
    context.Response.Headers.CacheControl = "no-store";
    context.Response.Headers.Pragma = "no-cache";
    return TypedResults.Ok(new AntiforgeryTokenResponse(tokens.RequestToken));
}).AllowAnonymous();

if (app.Environment.IsDevelopment())
    app.MapOpenApi("/openapi/{documentName}.json").AllowAnonymous();

// Nginx auth_request checks the same session as a regular request, including revocation.
// No account data is returned and no operation permissions are granted here.
app.MapGet("/internal/beta-access", Results<NoContent, StatusCodeHttpResult> (HttpContext context) =>
{
    context.Response.Headers.CacheControl = "private, no-store";
    if (context.CanPreviewStore()) return TypedResults.NoContent();
    return TypedResults.StatusCode(StatusCodes.Status403Forbidden);
}).AllowAnonymous().ExcludeFromDescription();

app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")
}).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("ready")
}).AllowAnonymous();

app.MapEmailCodeSignInEndpoints();
app.MapGoogleSignInEndpoints();
app.MapStepUpEndpoints();
app.MapRequestEndpoints();
app.MapAdminBadgeEndpoints();
app.MapScannerBridgeEndpoints();
app.MapCustomerEndpoints();
app.MapIdentityCurrentUserEndpoints();
app.MapIdentitySessionEndpoints();
app.MapProfileAvatarEndpoints();
app.MapAccountGovernanceEndpoints();
app.MapCustomerAddressEndpoints();
app.MapAuditEndpoints();
app.MapTrashEndpoints();
app.MapExportEndpoints();
app.MapBackupEndpoints();
app.MapConnectionsEndpoints();
app.MapDataResetEndpoints();
app.MapContentEndpoints();
app.MapOfferEndpoints();
app.MapBannerEndpoints();
app.MapContentMediaEndpoints();
app.MapReviewEndpoints();
app.MapBuilderEndpoints();
app.MapCommunityBuildEndpoints();
app.MapRetailEndpoints();
app.MapIdentityAdministrationEndpoints();
app.MapCatalogEndpoints();
app.MapPurchasingEndpoints();
app.MapInventoryEndpoints();
app.MapStorefrontEndpoints();
app.MapAccountEngagementEndpoints();
if (previewEnabled)
{
    app.MapPreviewInitializationEndpoints();
    app.MapPreviewEmailCodeEndpoints();
}

app.Run();

public partial class Program
{
}

public sealed record AntiforgeryTokenResponse(string? RequestToken);
