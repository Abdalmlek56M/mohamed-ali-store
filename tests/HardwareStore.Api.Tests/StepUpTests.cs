using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Identity.Authentication;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class StepUpTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Busy_admin_can_request_fifteen_codes_without_using_the_sign_in_budget()
    {
        const string path = "/api/v1/identity/step-up/request";
        const string email = "phase12-confirm@example.test";
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 9, 0, 0, TimeSpan.Zero));
        await EmailCodeSignInTests.CreateAccountAsync(database, email, verified: true, active: true,
            roleCode: "UserAdmin", "System.ManageUsers", "Catalog.ManageProducts");
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString, timeProvider: clock);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, email);
        for (var i = 0; i < 15; i++)
        {
            using var response = await TestSignIn.PostJsonAsync(client, path, new { });
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            if (i == 0)
            {
                using var duplicate = await TestSignIn.PostJsonAsync(client, path, new { });
                Assert.Equal(HttpStatusCode.TooManyRequests, duplicate.StatusCode);
                Assert.Equal(TimeSpan.FromSeconds(60), duplicate.Headers.RetryAfter?.Delta);
                var problem = await duplicate.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
                Assert.Equal(60, problem.GetProperty("retryAfterSeconds").GetInt32());
            }
            clock.Advance(TimeSpan.FromMinutes(2));
        }
        using var blocked = await TestSignIn.PostJsonAsync(client, path, new { });
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal(TimeSpan.FromMinutes(30), blocked.Headers.RetryAfter?.Delta);
        using var visitor = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var login = await TestSignIn.PostJsonAsync(visitor, "/api/v1/identity/email-code/request", new { email });
        Assert.Equal(HttpStatusCode.Accepted, login.StatusCode);
        await using var db = database.CreateIdentityContext();
        Assert.Equal(15, db.EmailCodes.Count(c => c.Purpose == EmailCodePurpose.StepUp));
        Assert.Equal(2, db.EmailCodes.Count(c => c.Purpose == EmailCodePurpose.SignIn));
        clock.Advance(TimeSpan.FromMinutes(30));
        using var reopened = await TestSignIn.PostJsonAsync(client, path, new { });
        Assert.Equal(HttpStatusCode.Accepted, reopened.StatusCode);
    }

    [Fact]
    public async Task Destructive_admin_action_needs_a_fresh_single_use_email_code()
    {
        var database = await fixture.CreateDatabaseAsync();
        const string email = "admin@example.test";
        await EmailCodeSignInTests.CreateAccountAsync(database, email, verified: true, active: true,
            roleCode: "UserAdmin", "System.ManageUsers", "Catalog.ManageProducts");
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, email);
        object Role(string code) => new { code, name = code, permissionCodes = new[] { "Catalog.ManageProducts" } };

        using var withoutCode = await TestSignIn.PostJsonAsync(client, "/api/v1/admin/identity/roles", Role("Editors"));
        Assert.Equal(HttpStatusCode.Forbidden, withoutCode.StatusCode);
        var problem = await withoutCode.Content.ReadFromJsonAsync<StepUpProblem>();
        Assert.True(problem!.Errors.ContainsKey(StepUpService.CodeField));

        using var request = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/step-up/request", new { });
        Assert.Equal(HttpStatusCode.Accepted, request.StatusCode);
        var code = await TestSignIn.LatestCodeAsync(factory.Services, email);
        Assert.Equal(EmailCodePurpose.StepUp, code.Purpose);
        var header = new Dictionary<string, string> { [StepUpService.HeaderName] = code.Code };

        using var confirmed = await TestSignIn.PostJsonAsync(client, "/api/v1/admin/identity/roles", Role("Editors"), header);
        Assert.Equal(HttpStatusCode.OK, confirmed.StatusCode);
        using var reused = await TestSignIn.PostJsonAsync(client, "/api/v1/admin/identity/roles", Role("Writers"), header);
        Assert.Equal(HttpStatusCode.Forbidden, reused.StatusCode);
    }

    [Fact]
    public async Task Wrong_step_up_codes_count_down_burn_record_audit_and_reject_expired_or_signin_codes_and_enforce_permission_first()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 18, 14, 0, 0, TimeSpan.Zero));
        const string adminEmail = "stepup-admin@example.test";
        await EmailCodeSignInTests.CreateAccountAsync(database, adminEmail, verified: true, active: true,
            roleCode: "UserAdmin", "System.ManageUsers", "Catalog.ManageProducts");
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString, timeProvider: clock);
        using var admin = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(admin, factory.Services, adminEmail);
        object Role(string code) => new { code, name = code, permissionCodes = new[] { "Catalog.ManageProducts" } };

        // A user without System.ManageUsers gets 403 permission error (no stepUpCode prompt) before step-up filter runs.
        using var customer = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(customer, factory.Services, "plain-cust@example.test");
        using var forbiddenNoPerm = await TestSignIn.PostJsonAsync(customer, "/api/v1/admin/identity/roles", Role("ForbiddenRole"));
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenNoPerm.StatusCode);
        Assert.DoesNotContain(StepUpService.CodeField, await forbiddenNoPerm.Content.ReadAsStringAsync());

        // Passing a SignIn code as X-Step-Up-Code must be rejected (purpose isolation).
        clock.Advance(TimeSpan.FromMinutes(2));
        (await TestSignIn.PostJsonAsync(admin, "/api/v1/identity/email-code/request", new { email = adminEmail })).Dispose();
        var signInCode = await TestSignIn.LatestCodeAsync(factory.Services, adminEmail);
        Assert.Equal(EmailCodePurpose.SignIn, signInCode.Purpose);
        using var wrongPurpose = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/identity/roles", Role("BadPurpose"),
            new Dictionary<string, string> { [StepUpService.HeaderName] = signInCode.Code });
        Assert.Equal(HttpStatusCode.Forbidden, wrongPurpose.StatusCode);

        // Request a real StepUp code and enter 5 wrong guesses -> burns code and writes Identity.StepUp.Failed audit events.
        (await TestSignIn.PostJsonAsync(admin, "/api/v1/identity/step-up/request", new { })).Dispose();
        var stepUp = await TestSignIn.LatestCodeAsync(factory.Services, adminEmail, differentFrom: signInCode.Code);
        Assert.Equal(EmailCodePurpose.StepUp, stepUp.Purpose);
        var wrong = stepUp.Code == "000000" ? "111111" : "000000";
        for (var expectedLeft = 4; expectedLeft >= 0; expectedLeft--)
        {
            using var bad = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/identity/roles", Role($"Try{expectedLeft}"),
                new Dictionary<string, string> { [StepUpService.HeaderName] = wrong });
            Assert.Equal(HttpStatusCode.Forbidden, bad.StatusCode);
            var body = await bad.Content.ReadAsStringAsync();
            if (expectedLeft > 0)
                Assert.Contains($"{expectedLeft} tries left", body);
        }
        // Now even the real code is burned.
        using var burned = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/identity/roles", Role("Burned"),
            new Dictionary<string, string> { [StepUpService.HeaderName] = stepUp.Code });
        Assert.Equal(HttpStatusCode.Forbidden, burned.StatusCode);

        // Verify Identity.StepUp.Failed was recorded in security_audit_events.
        await using (var audit = database.CreateAuditContext())
        {
            var failedEvents = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(
                audit.SecurityAuditEvents.Where(e => e.EventType == "Identity.StepUp.Failed"));
            Assert.True(failedEvents.Count >= 5);
        }

        // Expired StepUp code (> 5 min) is rejected.
        clock.Advance(TimeSpan.FromMinutes(2));
        (await TestSignIn.PostJsonAsync(admin, "/api/v1/identity/step-up/request", new { })).Dispose();
        var expiring = await TestSignIn.LatestCodeAsync(factory.Services, adminEmail, differentFrom: stepUp.Code);
        clock.Advance(TimeSpan.FromMinutes(6));
        using var expired = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/identity/roles", Role("Expired"),
            new Dictionary<string, string> { [StepUpService.HeaderName] = expiring.Code });
        Assert.Equal(HttpStatusCode.Forbidden, expired.StatusCode);
    }

    private sealed record StepUpProblem(int Status, Dictionary<string, string[]> Errors);
}
