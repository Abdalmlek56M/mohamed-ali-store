using System.Net;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class IdentityRateLimitingTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Customer_request_rate_limit_returns_429_with_600s_retry_after_and_throttles_audit_using_time_provider()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2027, 1, 15, 12, 0, 0, TimeSpan.Zero));
        await using var factory = new IdentityLoginApiFactory(
            database.ConnectionString,
            timeProvider: clock,
            configureTestServices: services =>
            {
                services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
                services.AddDbContextFactory<StorefrontDbContext>(options => options.UseNpgsql(database.ConnectionString));
            });
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        var csrf = await TestSignIn.CsrfAsync(client);

        async Task<HttpResponseMessage> HitAsync(int n)
        {
            var req = new HttpRequestMessage(HttpMethod.Post, "/api/v1/requests")
            {
                Content = System.Net.Http.Json.JsonContent.Create(new
                {
                    type = "Contact",
                    customerName = $"Rate User {n}",
                    phone = $"0101234567{n % 10}",
                    message = $"Rate limit test inquiry number {n} with enough text."
                })
            };
            req.Headers.Add("X-CSRF-TOKEN", csrf);
            return await client.SendAsync(req);
        }

        // PermitLimit for CustomerRequest is 5 per 10 minutes.
        for (var i = 0; i < 5; i++)
        {
            using var ok = await HitAsync(i);
            Assert.NotEqual(HttpStatusCode.TooManyRequests, ok.StatusCode);
        }

        // 6th request is rejected with 429 and Retry-After: 600 (10 min window, not 3600).
        using var sixth = await HitAsync(5);
        Assert.Equal(HttpStatusCode.TooManyRequests, sixth.StatusCode);
        Assert.Equal("600", sixth.Headers.RetryAfter?.Delta?.TotalSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture));

        // 7th request within the same minute is also 429, but audit write is throttled to 1/min.
        using var seventh = await HitAsync(6);
        Assert.Equal(HttpStatusCode.TooManyRequests, seventh.StatusCode);

        await using (var audit = database.CreateAuditContext())
        {
            var events = await audit.SecurityAuditEvents
                .Where(e => e.EventType == "Request.Submit.RateLimited")
                .ToListAsync();
            Assert.Single(events);
            Assert.Equal(clock.GetUtcNow(), events[0].OccurredAtUtc);
        }

        // Advance TimeProvider past 1 minute: next rejection writes a second audit event (proving TimeProvider is used, not DateTimeOffset.UtcNow).
        clock.Advance(TimeSpan.FromSeconds(65));
        using var eighth = await HitAsync(7);
        Assert.Equal(HttpStatusCode.TooManyRequests, eighth.StatusCode);

        await using (var audit = database.CreateAuditContext())
        {
            var count = await audit.SecurityAuditEvents
                .CountAsync(e => e.EventType == "Request.Submit.RateLimited");
            Assert.Equal(2, count);
        }
    }
}
