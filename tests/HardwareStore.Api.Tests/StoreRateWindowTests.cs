using System.Net;
using HardwareStore.Modules.Auditing;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

// Runs the production middleware in memory. No external traffic, real orders or mail.
public sealed class StoreRateWindowTests
{
    private sealed class Audit : ISecurityAuditWriter
    {
        public int Count { get; private set; }
        public Task WriteAsync(SecurityAuditEntry entry, CancellationToken cancellationToken = default)
        {
            Count++;
            return Task.CompletedTask;
        }
    }

    [Fact]
    [Trait("Category", "RealTimeWindow")]
    public async Task Shared_store_network_has_separate_scanner_and_search_budgets_and_recovers()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var audit = new Audit();
        builder.Services.AddSingleton<ISecurityAuditWriter>(audit);
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddIdentityRateLimiting();
        await using var app = builder.Build();
        app.Use(async (context, next) =>
        {
            context.Connection.RemoteIpAddress = IPAddress.Loopback;
            await next();
        });
        app.UseRouting();
        app.UseRateLimiter();
        app.MapGet("/search", () => TypedResults.NoContent()).RequireRateLimiting(IdentityRateLimitPolicies.CatalogSuggest);
        app.MapGet("/scan", () => TypedResults.NoContent()).RequireRateLimiting(IdentityRateLimitPolicies.ScannerBridgePush);
        await app.StartAsync();
        using var first = app.GetTestClient();
        using var second = app.GetTestClient();
        using var third = app.GetTestClient();
        HttpClient[] clients = [first, second, third];
        for (var i = 0; i < 120; i++)
        {
            using var search = await clients[i % 3].GetAsync("/search");
            Assert.Equal(HttpStatusCode.NoContent, search.StatusCode);
        }
        foreach (var client in clients)
        {
            using var blocked = await client.GetAsync("/search");
            Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
            Assert.Equal(TimeSpan.FromMinutes(1), blocked.Headers.RetryAfter?.Delta);
            using var scan = await client.GetAsync("/scan");
            Assert.Equal(HttpStatusCode.NoContent, scan.StatusCode);
        }
        Assert.Equal(1, audit.Count);
        // FixedWindowRateLimiter uses the runtime's monotonic clock, independent of the audit clock.
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(75));
        await Task.Delay(TimeSpan.FromSeconds(60), deadline.Token);
        while (true)
        {
            using var next = await first.GetAsync("/search", deadline.Token);
            if (next.StatusCode == HttpStatusCode.NoContent) break;
            Assert.Equal(HttpStatusCode.TooManyRequests, next.StatusCode);
            await Task.Delay(TimeSpan.FromMilliseconds(250), deadline.Token);
        }
    }
}
