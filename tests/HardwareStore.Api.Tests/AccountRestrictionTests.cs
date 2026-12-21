using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class AccountRestrictionTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly FirstOwnerBootstrapRequest OwnerRequest = new("mas-owner", "owner@example.test", "Mohamed Ali Owner");

    [Fact]
    public async Task Apply_and_reinstate_enforce_validation_delegation_merged_guard_concurrency_and_rejection_audit()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var managerRole = await admin.CreateRoleAsync(
            new CreateAdminIdentityRoleRequest("UserManager", "User Manager", ["System.ManageUsers"]),
            ownerId);
        var managerId = await EmailCodeSignInTests.CreateAccountAsync(database, "mgr@example.test", verified: true, active: true, roleCode: managerRole.Code);
        var customerId = await EmailCodeSignInTests.CreateAccountAsync(database, "target@example.test", verified: true, active: true, roleCode: "Customer");
        var mergedId = await EmailCodeSignInTests.CreateAccountAsync(database, "merged-target@example.test", verified: true, active: false, roleCode: "Customer");
        await using (var db = database.CreateIdentityContext())
        {
            (await db.UserAccounts.SingleAsync(a => a.Id == mergedId)).MergedIntoAccountId = customerId;
            await db.SaveChangesAsync();
        }

        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var scope = factory.Services.CreateScope();
        var restrictions = scope.ServiceProvider.GetRequiredService<AccountRestrictionService>();

        // Ban with an expiry date must be rejected (400).
        var banWithExpiry = await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ApplyAsync(customerId, ownerId,
                new RestrictionRequest("Ban", "Permanent ban should not accept expiry", DateTimeOffset.UtcNow.AddDays(5))));
        Assert.Equal(400, banWithExpiry.StatusCode);

        // Self-restriction (409), Owner restriction (409), merged account restriction (409), manager -> Owner delegation (403).
        Assert.Equal(409, (await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ApplyAsync(ownerId, ownerId, new RestrictionRequest("Suspension", "Self restriction test", null)))).StatusCode);
        Assert.Equal(409, (await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ApplyAsync(ownerId, ownerId, new RestrictionRequest("Ban", "Self ban restriction test", null)))).StatusCode);
        Assert.Equal(403, (await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ApplyAsync(ownerId, managerId, new RestrictionRequest("Suspension", "Manager restricting owner", null)))).StatusCode);
        Assert.Equal(409, (await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ApplyAsync(mergedId, ownerId, new RestrictionRequest("Suspension", "Restricting merged account", null)))).StatusCode);

        // Verify rejection audit was recorded for AccountRestrictionService denials.
        await using (var audit = database.CreateAuditContext())
            Assert.Contains(await audit.SecurityAuditEvents.Select(e => e.EventType).ToListAsync(),
                type => type == "Identity.AdministrationRejected");

        // Valid suspension succeeds and revokes active sessions.
        var suspended = await restrictions.ApplyAsync(customerId, ownerId,
            new RestrictionRequest("Suspension", "Temporary suspension for review", DateTimeOffset.UtcNow.AddHours(6)));
        Assert.True(suspended.IsActive);
        Assert.Equal("Suspension", suspended.Type);

        // Reinstate with reason > 1000 characters must return 400 (not 500 DB truncation).
        var tooLongReason = await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ReinstateAsync(suspended.Id, ownerId, new ReinstatementRequest(new string('r', 1001), suspended.RowVersion)));
        Assert.Equal(400, tooLongReason.StatusCode);

        // Stale RowVersion returns 409.
        var stale = await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ReinstateAsync(suspended.Id, ownerId, new ReinstatementRequest("Valid reinstatement reason", suspended.RowVersion + 1)));
        Assert.Equal(409, stale.StatusCode);

        // Valid reinstate succeeds, second reinstate returns 409.
        var reinstated = await restrictions.ReinstateAsync(suspended.Id, ownerId,
            new ReinstatementRequest("Cleared after verification", suspended.RowVersion));
        Assert.False(reinstated.IsActive);
        Assert.NotNull(reinstated.RevokedAtUtc);
        Assert.Equal(409, (await Assert.ThrowsAsync<IdentityException>(() =>
            restrictions.ReinstateAsync(suspended.Id, ownerId, new ReinstatementRequest("Already reinstated", reinstated.RowVersion)))).StatusCode);
    }

    [Fact]
    public async Task Restricted_account_cannot_receive_otp_or_confirm_pending_email_change()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var customerClient = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(customerClient, factory.Services, "restricted.flow@example.test");

        // Customer requests an email change BEFORE being restricted.
        using var stepUpReq = await TestSignIn.PostJsonAsync(customerClient, "/api/v1/identity/step-up/request", new { });
        Assert.Equal(HttpStatusCode.Accepted, stepUpReq.StatusCode);
        var stepUp = await TestSignIn.LatestCodeAsync(factory.Services, "restricted.flow@example.test");
        using var changeReq = await TestSignIn.PostJsonAsync(
            customerClient,
            "/api/v1/identity/email-change/request",
            new { newEmail = "escaped@example.test" },
            new Dictionary<string, string> { [StepUpService.HeaderName] = stepUp.Code });
        Assert.Equal(HttpStatusCode.OK, changeReq.StatusCode);
        await TestSignIn.DeliverOutboxAsync(factory.Services);
        var emailChange = Assert.Single(factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailChanges);
        var token = Uri.UnescapeDataString(emailChange.ConfirmUrl.Fragment.Split("token=", 2)[1]);

        Guid customerId;
        await using (var db = database.CreateIdentityContext())
            customerId = (await db.UserAccounts.SingleAsync(a => a.Email == "restricted.flow@example.test")).Id;

        using (var scope = factory.Services.CreateScope())
        {
            var restrictions = scope.ServiceProvider.GetRequiredService<AccountRestrictionService>();
            await restrictions.ApplyAsync(customerId, ownerId,
                new RestrictionRequest("Ban", "Banned before confirming email change", null));
        }

        // Anonymous confirm must refuse the restricted account with 401.
        using var anonClient = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var confirm = await TestSignIn.PostJsonAsync(anonClient, "/api/v1/identity/email-change/confirm", new { token });
        Assert.Equal(HttpStatusCode.Unauthorized, confirm.StatusCode);

        // OTP request for restricted account returns generic 202 but queues NO new email.
        var beforeEmails = factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailCodes.Count;
        using var otpReq = await TestSignIn.PostJsonAsync(anonClient, "/api/v1/identity/email-code/request",
            new { email = "restricted.flow@example.test" });
        Assert.Equal(HttpStatusCode.Accepted, otpReq.StatusCode);
        await TestSignIn.DeliverOutboxAsync(factory.Services);
        Assert.Equal(beforeEmails, factory.Services.GetRequiredService<InMemoryTestEmailProvider>().EmailCodes.Count);
    }
}
