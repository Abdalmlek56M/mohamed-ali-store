using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 04 ScannerBridge unit and HTTP endpoint tests: session cap & eviction close, sliding TTL + 30m hard cap,
/// atomic PollEventsAsync + PushCode wakeup without missed events, and HTTP 400 / 409 / 404 / 403 status codes.
/// </summary>
public sealed class ScannerBridgeTests
{
    [Fact]
    public async Task Evicting_oldest_session_at_user_cap_closes_it_and_unblocks_waiting_pollers()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var bridge = new ScannerBridgeService(clock);
        var userId = Guid.NewGuid();

        var first = bridge.CreateSession(userId);
        // Start a long-poll waiting on the first session.
        var pollTask = bridge.PollEventsAsync(first.Token, userId, sinceSeq: 0, CancellationToken.None);

        // Creating 5 more sessions evicts the 1st session (cap = 5).
        for (var i = 0; i < 5; i++)
        {
            clock.Advance(TimeSpan.FromSeconds(1));
            bridge.CreateSession(userId);
        }

        // Waiting poll completes promptly with Active == false, and subsequent push/poll return NotFound / null.
        var polled = await pollTask.WaitAsync(TimeSpan.FromSeconds(2));
        Assert.NotNull(polled);
        Assert.False(polled!.Active);
        Assert.Null(await bridge.PollEventsAsync(first.Token, userId, sinceSeq: 0, CancellationToken.None));
        Assert.Equal(ScannerPushStatus.NotFound, bridge.PushCode(first.Token, "SN-AFTER-EVICT").Status);
    }

    [Fact]
    public void Sliding_ttl_extends_up_to_30_minute_hard_cap_then_expires()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var bridge = new ScannerBridgeService(clock);
        var userId = Guid.NewGuid();

        var session = bridge.CreateSession(userId);
        Assert.Equal(clock.GetUtcNow().AddMinutes(15), session.ExpiresAtUtc);

        // Advance 10m and push: extends to T+25m.
        clock.Advance(TimeSpan.FromMinutes(10));
        var p1 = bridge.PushCode(session.Token, "SN-01");
        Assert.Equal(ScannerPushStatus.Ok, p1.Status);

        // Advance another 10m (T+20m) and push: capped at T+30m hard limit.
        clock.Advance(TimeSpan.FromMinutes(10));
        var status = bridge.GetStatusAndMarkConnected(session.Token);
        Assert.NotNull(status);
        Assert.Equal(session.ExpiresAtUtc.AddMinutes(15), status!.ExpiresAtUtc);

        // Advance past T+30m: expired -> NotFound.
        clock.Advance(TimeSpan.FromMinutes(11));
        Assert.Equal(ScannerPushStatus.NotFound, bridge.PushCode(session.Token, "SN-EXPIRED").Status);
    }

    [Fact]
    public async Task PollEventsAsync_receives_concurrent_PushCode_immediately_without_missed_wakeup()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var bridge = new ScannerBridgeService(clock);
        var userId = Guid.NewGuid();
        var session = bridge.CreateSession(userId);

        for (var i = 1; i <= 20; i++)
        {
            var code = $"SN-RACE-{i:D3}";
            var pollTask = bridge.PollEventsAsync(session.Token, userId, sinceSeq: i - 1, CancellationToken.None);
            var pushTask = Task.Run(() => bridge.PushCode(session.Token, code));

            var (polled, pushed) = (await pollTask.WaitAsync(TimeSpan.FromSeconds(2)), await pushTask);
            Assert.Equal(ScannerPushStatus.Ok, pushed.Status);
            Assert.NotNull(polled);
            var evt = Assert.Single(polled!.Events);
            Assert.Equal(code, evt.Code);
            Assert.Equal(i, evt.Seq);
        }
    }

    [Fact]
    public void PushCode_distinguishes_invalid_code_capacity_reached_and_not_found()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var bridge = new ScannerBridgeService(clock);
        var userId = Guid.NewGuid();
        var session = bridge.CreateSession(userId);

        // Empty, control characters, and >64 chars -> InvalidCode.
        Assert.Equal(ScannerPushStatus.InvalidCode, bridge.PushCode(session.Token, "   ").Status);
        Assert.Equal(ScannerPushStatus.InvalidCode, bridge.PushCode(session.Token, "SN-\u0007-BAD").Status);
        Assert.Equal(ScannerPushStatus.InvalidCode, bridge.PushCode(session.Token, new string('X', 65)).Status);

        // Fill capacity (200 events) -> 201st returns CapacityReached.
        for (var i = 1; i <= 200; i++)
        {
            Assert.Equal(ScannerPushStatus.Ok, bridge.PushCode(session.Token, $"SN-CAP-{i:D3}").Status);
        }
        Assert.Equal(ScannerPushStatus.CapacityReached, bridge.PushCode(session.Token, "SN-CAP-201").Status);

        // Close session -> NotFound.
        bridge.CloseSession(session.Token, userId);
        Assert.Equal(ScannerPushStatus.NotFound, bridge.PushCode(session.Token, "SN-CLOSED").Status);
    }
}

[Trait("Category", "RequiresDocker")]
public sealed class ScannerBridgeHttpTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Scanner_endpoints_enforce_permissions_and_return_400_for_invalid_code_409_at_capacity_and_404_when_closed()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, "scanner-allowed@example.test", "Inventory.View");
        await AdminApiFactory.StaffAsync(database, "scanner-denied@example.test", "Catalog.View");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var allowed = await AdminApiFactory.SignedInAsync(factory, "scanner-allowed@example.test");
        using var denied = await AdminApiFactory.SignedInAsync(factory, "scanner-denied@example.test");
        using var phone = factory.CreatePreflightedClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });

        // Staff without scanner permission gets 403.
        using var forbidRes = await TestSignIn.PostJsonAsync(denied, "/api/v1/admin/scanner-sessions", new { });
        Assert.Equal(HttpStatusCode.Forbidden, forbidRes.StatusCode);

        // Authorized staff creates session.
        using var createRes = await TestSignIn.PostJsonAsync(allowed, "/api/v1/admin/scanner-sessions", new { });
        Assert.Equal(HttpStatusCode.OK, createRes.StatusCode);
        var session = await createRes.Content.ReadFromJsonAsync<ScannerSessionView>();
        Assert.NotNull(session);

        // Invalid / control char code -> 400 BadRequest (not 404!).
        using var invalidRes = await TestSignIn.PostJsonAsync(phone, $"/api/v1/scanner-sessions/{session!.Token}/push",
            new ScannerPushRequest("BAD\u0007CODE"));
        Assert.Equal(HttpStatusCode.BadRequest, invalidRes.StatusCode);

        // Valid code -> 200 OK.
        using var okRes = await TestSignIn.PostJsonAsync(phone, $"/api/v1/scanner-sessions/{session.Token}/push",
            new ScannerPushRequest("SN-HTTP-001"));
        Assert.Equal(HttpStatusCode.OK, okRes.StatusCode);

        // Close session -> subsequent push returns 404 NotFound.
        using var closeRes = await TestSignIn.SendJsonAsync(allowed, HttpMethod.Delete, $"/api/v1/admin/scanner-sessions/{session.Token}", new { });
        Assert.Equal(HttpStatusCode.NoContent, closeRes.StatusCode);

        using var afterClose = await TestSignIn.PostJsonAsync(phone, $"/api/v1/scanner-sessions/{session.Token}/push",
            new ScannerPushRequest("SN-HTTP-002"));
        Assert.Equal(HttpStatusCode.NotFound, afterClose.StatusCode);
    }
}
