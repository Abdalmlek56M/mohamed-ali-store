using HardwareStore.Common.Domain;
using System.Security.Cryptography;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>Staff profile support actions (internal note, sign out everywhere) and the staff ↔ customer link.</summary>
[Trait("Category", "RequiresDocker")]
public sealed class StaffProfileTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly FirstOwnerBootstrapRequest OwnerRequest = new("mas-owner", "owner@example.test", "Mohamed Ali Owner");

    private static Task<Guid> StaffAsync(OwnerBootstrapDatabase database, string email, params string[] permissions) =>
        EmailCodeSignInTests.CreateAccountAsync(database, email, verified: true, active: true, roleCode: $"{email}-role", permissions);

    private static async Task SetContactAsync(OwnerBootstrapDatabase database, Guid accountId, string? phone, string? personEmail = null)
    {
        await using var db = database.CreateIdentityContext();
        var person = await db.UserAccounts.Where(account => account.Id == accountId).Select(account => account.Person).SingleAsync();
        person.PhoneNumber = phone;
        if (personEmail is not null) person.Email = personEmail;
        await db.SaveChangesAsync();
    }

    private static async Task AddSessionAsync(OwnerBootstrapDatabase database, Guid accountId)
    {
        await using var db = database.CreateIdentityContext();
        var now = DateTimeOffset.UtcNow;
        var authVersion = await db.UserAccounts.Where(a => a.Id == accountId).Select(a => a.AuthorizationVersion).SingleAsync();
        db.AuthSessions.Add(new AuthSession
        {
            SessionKeyHash = RandomNumberGenerator.GetBytes(32), UserAccountId = accountId, ProtectedTicket = [1, 2, 3],
            CreatedAtUtc = now, LastActivityAtUtc = now, IdleExpiresAtUtc = now.AddHours(1), AbsoluteExpiresAtUtc = now.AddHours(8),
            IdleTimeoutSeconds = 1800, AuthorizationVersion = authVersion, RbacRevision = (await db.AuthorizationStates.SingleAsync()).RbacRevision, RowVersion = 1
        });
        await db.SaveChangesAsync();
    }

    private static async Task<List<string>> AuditTypesAsync(OwnerBootstrapDatabase database)
    {
        await using var audit = database.CreateAuditContext();
        return await audit.SecurityAuditEvents.Select(entry => entry.EventType).ToListAsync();
    }

    [Fact]
    public async Task Staff_note_is_trimmed_cleared_limited_and_audited()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var staffId = await StaffAsync(database, "note-staff@example.test");

        await admin.SetStaffNoteAsync(staffId, "  covers weekends  ", ownerId);
        Assert.Equal("covers weekends", (await admin.GetStaffAccountAsync(staffId))!.Note);

        await admin.SetStaffNoteAsync(staffId, "   ", ownerId);
        Assert.Null((await admin.GetStaffAccountAsync(staffId))!.Note);

        var tooLong = await Assert.ThrowsAsync<IdentityException>(() => admin.SetStaffNoteAsync(staffId, new string('x', 2001), ownerId));
        Assert.Equal(400, tooLong.StatusCode);
        Assert.Contains("Identity.UserNoteChanged", await AuditTypesAsync(database));
    }

    [Fact]
    public async Task Sign_out_everywhere_revokes_sessions_and_refuses_own_account_and_owner_for_a_manager()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var staffId = await StaffAsync(database, "signout-staff@example.test");
        var managerId = await StaffAsync(database, "manager@example.test", "System.ManageUsers");
        await AddSessionAsync(database, staffId);
        await AddSessionAsync(database, staffId);
        Assert.Equal(2, (await admin.GetStaffAccountAsync(staffId))!.ActiveSessions);

        await admin.SignOutStaffEverywhereAsync(staffId, ownerId);

        Assert.Equal(0, (await admin.GetStaffAccountAsync(staffId))!.ActiveSessions);
        await using (var db = database.CreateIdentityContext())
            Assert.Equal(0, await db.AuthSessions.CountAsync(session => session.UserAccountId == staffId && session.RevokedAtUtc == null));
        Assert.Contains("Identity.UserSignedOutAll", await AuditTypesAsync(database));

        var own = await Assert.ThrowsAsync<IdentityException>(() => admin.SignOutStaffEverywhereAsync(ownerId, ownerId));
        Assert.Equal(409, own.StatusCode);
        var owner = await Assert.ThrowsAsync<IdentityException>(() => admin.SignOutStaffEverywhereAsync(ownerId, managerId));
        Assert.Equal(403, owner.StatusCode);
    }

    [Fact]
    public async Task Link_follows_shared_phone_or_email_in_both_directions_and_skips_others_and_merged_customers()
    {
        var database = await fixture.CreateDatabaseAsync();
        await database.CreateService().BootstrapAsync(OwnerRequest);
        var links = new StaffCustomerLinkService(new LinkContextFactory(database));
        var staff = await StaffAsync(database, "link-staff@example.test");
        await SetContactAsync(database, staff, "+20 101 234 5678");
        var byPhone = await CustomerAdminTests.CustomerAsync(database, "by-phone", "01012345678");
        var byEmail = await CustomerAdminTests.CustomerAsync(database, "by-email");
        await SetContactAsync(database, byEmail, null, "LINK-Staff@Example.test");
        var unrelated = await CustomerAdminTests.CustomerAsync(database, "unrelated", "01199999999");
        var merged = await CustomerAdminTests.CustomerAsync(database, "merged", "01012345678");
        await using (var db = database.CreateIdentityContext())
        {
            (await db.UserAccounts.SingleAsync(account => account.Id == merged)).MergedIntoAccountId = byPhone;
            await db.SaveChangesAsync();
        }

        var customers = await links.CustomersOfStaffAsync(staff);
        Assert.Equal(new[] { byPhone, byEmail }.Order(), customers.Select(item => item.Id).Order());
        Assert.DoesNotContain(customers, item => item.Id == unrelated || item.Id == merged);

        Assert.Equal([staff], (await links.StaffOfCustomerAsync(byPhone)).Select(item => item.Id));
        Assert.Equal([staff], (await links.StaffOfCustomerAsync(byEmail)).Select(item => item.Id));
        Assert.Empty(await links.StaffOfCustomerAsync(unrelated));
    }

    [Fact]
    public async Task An_avatar_is_replaced_and_removed_and_the_previous_key_comes_back_for_cleanup()
    {
        var database = await fixture.CreateDatabaseAsync();
        var profiles = database.CreateProfileService();
        var accountId = await StaffAsync(database, "avatar-staff@example.test");

        Assert.Null(await profiles.ReplaceAvatarAsync(accountId, "avatars/first.webp"));
        Assert.Equal("avatars/first.webp", await profiles.ReplaceAvatarAsync(accountId, "avatars/second.webp"));
        Assert.Equal("avatars/second.webp", (await profiles.GetAuthorsAsync([accountId]))[accountId].AvatarStorageKey);
        Assert.Equal("avatars/second.webp", await profiles.ReplaceAvatarAsync(accountId, null));
        Assert.Null((await profiles.GetAuthorsAsync([accountId]))[accountId].AvatarStorageKey);

        var inactiveId = await EmailCodeSignInTests.CreateAccountAsync(database, "avatar-gone@example.test", verified: true, active: false, roleCode: "avatar-gone-role", []);
        await Assert.ThrowsAsync<UnauthenticatedException>(() => profiles.ReplaceAvatarAsync(inactiveId, "avatars/x.webp"));
        await Assert.ThrowsAsync<UnauthenticatedException>(() => profiles.ReplaceAvatarAsync(Guid.NewGuid(), null));
    }

    [Fact]
    public async Task Authors_are_the_active_accounts_among_the_ids_each_once()
    {
        var database = await fixture.CreateDatabaseAsync();
        var profiles = database.CreateProfileService();
        var active = await StaffAsync(database, "author-active@example.test");
        var inactive = await EmailCodeSignInTests.CreateAccountAsync(database, "author-off@example.test", verified: true, active: false, roleCode: "author-off-role", []);

        Assert.Empty(await profiles.GetAuthorsAsync([]));
        var authors = await profiles.GetAuthorsAsync([active, active, inactive, Guid.NewGuid()]);
        var author = Assert.Single(authors);
        Assert.Equal(active, author.Key);
        Assert.False(string.IsNullOrWhiteSpace(author.Value.Name));
        Assert.DoesNotContain("@", author.Value.Name);
        Assert.NotEqual("author-active@example.test", author.Value.Name);
    }

    [Fact]
    public async Task Authors_use_safe_public_display_name_and_never_leak_emails()
    {
        var database = await fixture.CreateDatabaseAsync();
        var profiles = database.CreateProfileService();
        var named = await StaffAsync(database, "ahmed.private@example.test");
        var emailAsName = await StaffAsync(database, "secret.person@example.test");
        await profiles.UpdateAsync(named, new UpdateIdentityProfileRequest("Ahmed Hassan", null));
        await profiles.UpdateAsync(emailAsName, new UpdateIdentityProfileRequest("secret.person@example.test", null));

        var authors = await profiles.GetAuthorsAsync([named, emailAsName]);

        Assert.Equal("Ahmed", authors[named].Name);
        Assert.DoesNotContain("@", authors[named].Name);
        Assert.DoesNotContain("@", authors[emailAsName].Name);
        Assert.Equal("Mohamed Ali customer", authors[emailAsName].Name);
    }

    [Fact]
    public async Task Staff_and_customer_active_session_counts_exclude_stale_rbac_and_auth_version_sessions()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var staffId = await StaffAsync(database, "stale-staff@example.test");
        var customerId = await CustomerAdminTests.CustomerAsync(database, "stale-cust");
        await AddSessionAsync(database, staffId);
        await AddSessionAsync(database, customerId);

        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var scope = factory.Services.CreateScope();
        var customers = scope.ServiceProvider.GetRequiredService<CustomerAdminService>();
        Assert.Equal(1, (await admin.GetStaffAccountAsync(staffId))!.ActiveSessions);
        Assert.Equal(1, (await customers.GetAsync(customerId)).ActiveSessions);

        // Role permission update increments RbacRevision -> stale sessions are no longer active.
        var tempRole = await admin.CreateRoleAsync(new CreateAdminIdentityRoleRequest("TempRole", "Temp", ["Catalog.View"]), ownerId);
        await admin.UpdateRolePermissionsAsync(tempRole.Id, new UpdateAdminIdentityRolePermissionsRequest([]), ownerId);

        Assert.Equal(0, (await admin.GetStaffAccountAsync(staffId))!.ActiveSessions);
        Assert.Equal(0, (await customers.GetAsync(customerId)).ActiveSessions);
    }

    [Fact]
    public async Task Profile_patch_updates_full_name_phone_and_audits_and_sensitive_endpoints_set_no_store()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, "owner@example.test");

        using var patch = await TestSignIn.SendJsonAsync(client, HttpMethod.Patch, "/api/v1/identity/profile",
            new { fullName = "Mohamed Ali Updated", phoneNumber = "01021784472" });
        Assert.Equal(System.Net.HttpStatusCode.OK, patch.StatusCode);
        Assert.Equal("no-store", patch.Headers.CacheControl?.ToString());
        var body = await patch.Content.ReadAsStringAsync();
        Assert.Contains("Mohamed Ali Updated", body);

        await using (var audit = database.CreateAuditContext())
        {
            var evt = await audit.SecurityAuditEvents.SingleAsync(e => e.EventType == "Identity.ProfileUpdated");
            using var doc = System.Text.Json.JsonDocument.Parse(evt.SafeMetadata);
            Assert.True(doc.RootElement.GetProperty("changed").GetBoolean());
        }

        // Verify Cache-Control: no-store on GET /api/v1/admin/identity/users/{id}/restrictions.
        using var restrictionsRes = await client.GetAsync($"/api/v1/admin/identity/users/{ownerId}/restrictions");
        Assert.Equal(System.Net.HttpStatusCode.OK, restrictionsRes.StatusCode);
        Assert.Equal("no-store", restrictionsRes.Headers.CacheControl?.ToString());
    }

    private sealed class LinkContextFactory(OwnerBootstrapDatabase database) : IDbContextFactory<IdentityDbContext>
    {
        public IdentityDbContext CreateDbContext() => database.CreateIdentityContext();
    }
}
