using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class IdentityEmailChangeTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Email_change_validates_address_revokes_sessions_and_old_email_codes_and_rejects_reuse_or_expiry()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 18, 12, 0, 0, TimeSpan.Zero));
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString, timeProvider: clock);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, "old.user@example.test");

        // Invalid address (double @) must be rejected with 400 (never lock out account!).
        var stepUp1 = await StepUpHeaderAsync(client, factory.Services, "old.user@example.test");
        using var badEmail = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/email-change/request",
            new { newEmail = "broken@@example.test" }, stepUp1);
        Assert.Equal(HttpStatusCode.BadRequest, badEmail.StatusCode);

        // Request an active sign-in OTP for the old email before confirming change.
        clock.Advance(TimeSpan.FromMinutes(2));
        using var oldOtpReq = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/email-code/request",
            new { email = "old.user@example.test" });
        Assert.Equal(HttpStatusCode.Accepted, oldOtpReq.StatusCode);
        var oldOtp = await TestSignIn.LatestCodeAsync(factory.Services, "old.user@example.test");

        // Valid email change request.
        var stepUp2 = await StepUpHeaderAsync(client, factory.Services, "old.user@example.test");
        using var okReq = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/email-change/request",
            new { newEmail = "new.user@example.test" }, stepUp2);
        Assert.Equal(HttpStatusCode.OK, okReq.StatusCode);
        await TestSignIn.DeliverOutboxAsync(factory.Services);
        var token = ExtractToken(factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailChanges.Last());

        // Confirm completes change, revokes old session AND revokes active EmailCode for old email.
        using var anon = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var confirm = await TestSignIn.PostJsonAsync(anon, "/api/v1/identity/email-change/confirm", new { token });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);

        // Old session is revoked.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/identity/me")).StatusCode);

        // Old OTP code for old email must be revoked so it cannot be used to create a rogue account.
        await using (var db = database.CreateIdentityContext())
        {
            var oldNormalized = IdentityLoginService.NormalizeIdentifier("old.user@example.test");
            Assert.False(await db.EmailCodes.AnyAsync(c =>
                c.NormalizedEmail == oldNormalized && c.UsedAtUtc == null && c.RevokedAtUtc == null));
            Assert.Equal("new.user@example.test", (await db.UserAccounts.SingleAsync()).Email);
        }

        // Token reuse returns 400.
        using var reuse = await TestSignIn.PostJsonAsync(anon, "/api/v1/identity/email-change/confirm", new { token });
        Assert.Equal(HttpStatusCode.BadRequest, reuse.StatusCode);

        // Expired token returns 400.
        using var freshClient = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(freshClient, factory.Services, "new.user@example.test");
        var stepUp3 = await StepUpHeaderAsync(freshClient, factory.Services, "new.user@example.test");
        using var expireReq = await TestSignIn.PostJsonAsync(freshClient, "/api/v1/identity/email-change/request",
            new { newEmail = "expired.target@example.test" }, stepUp3);
        Assert.Equal(HttpStatusCode.OK, expireReq.StatusCode);
        await TestSignIn.DeliverOutboxAsync(factory.Services);
        var expToken = ExtractToken(factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailChanges.Last());
        clock.Advance(TimeSpan.FromMinutes(31));
        using var expiredConfirm = await TestSignIn.PostJsonAsync(anon, "/api/v1/identity/email-change/confirm", new { token = expToken });
        Assert.Equal(HttpStatusCode.BadRequest, expiredConfirm.StatusCode);
    }

    [Fact]
    public async Task Concurrent_email_change_confirms_to_same_target_return_409_never_500()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var clientA = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var clientB = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(clientA, factory.Services, "user-a@example.test");
        await TestSignIn.SignInAsync(clientB, factory.Services, "user-b@example.test");

        var stepA = await StepUpHeaderAsync(clientA, factory.Services, "user-a@example.test");
        var stepB = await StepUpHeaderAsync(clientB, factory.Services, "user-b@example.test");
        using var reqA = await TestSignIn.PostJsonAsync(clientA, "/api/v1/identity/email-change/request",
            new { newEmail = "contested@example.test" }, stepA);
        using var reqB = await TestSignIn.PostJsonAsync(clientB, "/api/v1/identity/email-change/request",
            new { newEmail = "contested@example.test" }, stepB);
        Assert.Equal(HttpStatusCode.OK, reqA.StatusCode);
        Assert.Equal(HttpStatusCode.OK, reqB.StatusCode);
        await TestSignIn.DeliverOutboxAsync(factory.Services);

        var tokens = factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailChanges
            .Select(ExtractToken).ToArray();
        Assert.Equal(2, tokens.Length);

        async Task<HttpStatusCode> ConfirmAsync(string token)
        {
            using var anon = factory.CreatePreflightedClient(new() { HandleCookies = true });
            using var res = await TestSignIn.PostJsonAsync(anon, "/api/v1/identity/email-change/confirm", new { token });
            return res.StatusCode;
        }

        var results = await Task.WhenAll(ConfirmAsync(tokens[0]), ConfirmAsync(tokens[1]));
        Assert.Single(results, status => status == HttpStatusCode.OK);
        Assert.Single(results, status => status == HttpStatusCode.Conflict);
    }

    private static string ExtractToken(EmailChangeMessage message) =>
        Uri.UnescapeDataString(message.ConfirmUrl.Fragment.Split("token=", 2)[1]);

    private static async Task<Dictionary<string, string>> StepUpHeaderAsync(HttpClient client, IServiceProvider services, string email)
    {
        using var req = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/step-up/request", new { });
        Assert.Equal(HttpStatusCode.Accepted, req.StatusCode);
        var code = await TestSignIn.LatestCodeAsync(services, email);
        Assert.Equal(EmailCodePurpose.StepUp, code.Purpose);
        return new Dictionary<string, string> { [StepUpService.HeaderName] = code.Code };
    }
}
