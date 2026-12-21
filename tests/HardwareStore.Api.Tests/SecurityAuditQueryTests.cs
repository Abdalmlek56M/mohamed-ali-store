using HardwareStore.Modules.Auditing;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class SecurityAuditQueryPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Query_filters_and_returns_only_whitelisted_metadata()
    {
        var database = await fixture.CreateDatabaseAsync();
        var now = DateTimeOffset.UtcNow;
        await using (var audit = database.CreateAuditContext())
        {
            audit.SecurityAuditEvents.AddRange(
                new SecurityAuditEvent
                {
                    Id = Guid.CreateVersion7(),
                    EventType = "Identity.EmailDelivery.Sent",
                    Outcome = "Succeeded",
                    ActorKind = "System",
                    SafeMetadata =
                        "{\"kind\":\"EmailVerification\",\"attempts\":2,\"roles\":[\"Owner\",\"Support\"]," +
                        "\"token\":\"SUPER-SECRET\",\"email\":\"customer@example.test\",\"ip\":\"10.0.0.1\",\"url\":\"http://x\"}"
                },
                new SecurityAuditEvent
                {
                    Id = Guid.CreateVersion7(),
                    EventType = "Identity.Login.Rejected",
                    Outcome = "Rejected",
                    ActorKind = "Anonymous",
                    SafeMetadata = "{\"reason\":\"InvalidCredentials\"}"
                },
                new SecurityAuditEvent
                {
                    Id = Guid.CreateVersion7(),
                    EventType = "Identity.AddressUpdated",
                    Outcome = "Succeeded",
                    ActorKind = "User",
                    SafeMetadata = "{\"addressId\":\"abc\",\"isDefault\":true,\"label\":\"Home\"}"
                });
            await audit.SaveChangesAsync();
        }

        var service = new SecurityAuditQueryService(new AuditFactory(database.ConnectionString));
        var page = await service.QueryAsync(new SecurityAuditQuery(PageSize: 2));
        Assert.Equal(3, page.Total);
        Assert.Equal(2, page.Items.Count);

        var emailEvent = (await service.QueryAsync(new SecurityAuditQuery(EventType: "emaildelivery")))
            .Items.Single();
        Assert.Equal("Identity.EmailDelivery.Sent", emailEvent.EventType);
        Assert.Equal("2", emailEvent.Metadata["attempts"]);
        Assert.Equal("Owner, Support", emailEvent.Metadata["roles"]);
        Assert.Equal("EmailVerification", emailEvent.Metadata["kind"]);
        Assert.False(emailEvent.Metadata.ContainsKey("token"));
        Assert.False(emailEvent.Metadata.ContainsKey("email"));
        Assert.False(emailEvent.Metadata.ContainsKey("ip"));
        Assert.False(emailEvent.Metadata.ContainsKey("url"));

        var rejected = await service.QueryAsync(new SecurityAuditQuery(Outcome: "Rejected"));
        Assert.Single(rejected.Items);
        Assert.Equal("InvalidCredentials", rejected.Items[0].Metadata["reason"]);

        var search = await service.QueryAsync(new SecurityAuditQuery(Search: "address"));
        Assert.Single(search.Items);
        Assert.Equal("true", search.Items[0].Metadata["isDefault"]);

        var range = await service.QueryAsync(new SecurityAuditQuery(
            FromUtc: now.AddMinutes(-5),
            ToUtc: now.AddMinutes(5)));
        Assert.Equal(3, range.Total);

        var invalidRange = await Assert.ThrowsAsync<HardwareStore.Common.Domain.AuditException>(() =>
            service.QueryAsync(new SecurityAuditQuery(
                FromUtc: now,
                ToUtc: now.AddMinutes(-1))));
        Assert.Equal(400, invalidRange.StatusCode);
    }

    [Fact]
    public async Task Real_identity_and_system_metadata_keys_are_exposed_while_secrets_stay_redacted_and_writer_uses_time_provider()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(new("mas-owner", "owner@example.test", "Mohamed Ali Owner"))).UserAccountId;
        var admin = database.CreateAdministrationService();
        await admin.CreateRoleAsync(new CreateAdminIdentityRoleRequest("Ops", "Ops", ["Catalog.View"]), ownerId);

        var fixedTime = new DateTimeOffset(2026, 6, 15, 10, 30, 0, TimeSpan.Zero);
        var writer = new SecurityAuditWriter(new AuditFactory(database.ConnectionString), new MutableTimeProvider(fixedTime));
        await writer.WriteAsync(new SecurityAuditEntry(
            "System.CompositeAuditTest",
            "Succeeded",
            "System",
            SafeMetadata: System.Text.Json.JsonSerializer.Serialize(new
            {
                emailKind = "EmailCode",
                emailQueued = true,
                emailVerifiedByOperator = true,
                dataset = "orders",
                format = "xlsx",
                rows = 42,
                runId = "run-1",
                sections = new[] { "orders", "stock" },
                section = "payment",
                targetVersion = 3,
                action = "saveDraft",
                sourceAccountId = ownerId,
                email = "secret@example.test",
                newEmail = "secret2@example.test",
                token = "raw-secret-token",
                ip = "192.168.1.1"
            })));

        var service = new SecurityAuditQueryService(new AuditFactory(database.ConnectionString));

        var roleCreated = (await service.QueryAsync(new SecurityAuditQuery(EventType: "Identity.RoleCreated"))).Items.Single();
        Assert.Equal("Ops", roleCreated.Metadata["role"]);
        Assert.Equal("Catalog.View", roleCreated.Metadata["permissions"]);

        var bootstrap = (await service.QueryAsync(new SecurityAuditQuery(EventType: "Owner.Bootstrapped"))).Items.Single();
        Assert.Equal("FirstOwnerBootstrap", bootstrap.Metadata["source"]);
        Assert.Equal("LocalOperator", bootstrap.Metadata["ownershipProof"]);
        Assert.Equal("true", bootstrap.Metadata["emailVerifiedByOperator"]);

        var composite = (await service.QueryAsync(new SecurityAuditQuery(EventType: "System.CompositeAuditTest"))).Items.Single();
        Assert.Equal(fixedTime, composite.OccurredAtUtc);
        Assert.Equal("EmailCode", composite.Metadata["emailKind"]);
        Assert.Equal("true", composite.Metadata["emailQueued"]);
        Assert.Equal("true", composite.Metadata["emailVerifiedByOperator"]);
        Assert.Equal("orders", composite.Metadata["dataset"]);
        Assert.Equal("xlsx", composite.Metadata["format"]);
        Assert.Equal("42", composite.Metadata["rows"]);
        Assert.Equal("run-1", composite.Metadata["runId"]);
        Assert.Equal("orders, stock", composite.Metadata["sections"]);
        Assert.Equal("payment", composite.Metadata["section"]);
        Assert.Equal("3", composite.Metadata["targetVersion"]);
        Assert.Equal("saveDraft", composite.Metadata["action"]);
        Assert.Equal(ownerId.ToString(), composite.Metadata["sourceAccountId"]);
        Assert.False(composite.Metadata.ContainsKey("email"));
        Assert.False(composite.Metadata.ContainsKey("newEmail"));
        Assert.False(composite.Metadata.ContainsKey("token"));
        Assert.False(composite.Metadata.ContainsKey("ip"));
    }

    private sealed class AuditFactory(string connectionString)
        : Microsoft.EntityFrameworkCore.IDbContextFactory<SecurityAuditDbContext>
    {
        public SecurityAuditDbContext CreateDbContext() =>
            new(new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<SecurityAuditDbContext>()
                .UseNpgsql(connectionString).Options);
    }
}
