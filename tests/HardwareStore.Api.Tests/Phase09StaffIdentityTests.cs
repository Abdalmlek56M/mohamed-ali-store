using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase09StaffIdentityTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly FirstOwnerBootstrapRequest OwnerRequest = new("mas-owner", "owner@example.test", "Store Owner");

    [Fact]
    public async Task Payroll_staff_list_is_not_limited_by_customer_or_staff_volume()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var staffRole = await admin.CreateRoleAsync(new("PayrollStaff", "Payroll Staff", []), ownerId);
        var expectedStaff = new HashSet<Guid> { ownerId };
        Guid disabledId;
        Guid mergedId;
        Guid formerStaffId;
        await using (var db = database.CreateIdentityContext())
        {
            var customerRole = await db.Roles.SingleAsync(role => role.Code == "Customer");
            customerRole.Code = "CUSTOMER";
            for (var index = 1; index <= 205; index++)
            {
                AddAccount(db, $"a-customer-{index:D3}", index, customerRole.Id);
                expectedStaff.Add(AddAccount(db, $"z-staff-{index:D3}", 1000 + index, staffRole.Id).Id);
            }

            var formerStaff = AddAccount(db, "former-staff", 2001, customerRole.Id);
            formerStaff.Person.IsEmployee = true;
            formerStaffId = formerStaff.Id;
            var disabled = AddAccount(db, "disabled-staff", 2002, staffRole.Id);
            disabled.IsActive = false;
            disabledId = disabled.Id;
            expectedStaff.Add(disabledId);
            var merged = AddAccount(db, "merged-staff", 2003, staffRole.Id);
            merged.IsActive = false;
            merged.MergedIntoAccountId = formerStaffId;
            mergedId = merged.Id;
            await db.SaveChangesAsync();
        }

        var staff = await admin.GetPayrollStaffAsync();
        Assert.Equal(expectedStaff.Count, staff.Count);
        Assert.All(staff, user => Assert.Contains(user.Id, expectedStaff));
        Assert.False(Assert.Single(staff, user => user.Id == disabledId).IsActive);
        Assert.True(await admin.IsActiveStaffAsync(ownerId));
        Assert.False(await admin.IsActiveStaffAsync(disabledId));
        Assert.False(await admin.IsActiveStaffAsync(mergedId));
        Assert.False(await admin.IsActiveStaffAsync(formerStaffId));
        Assert.False(await admin.IsActiveStaffAsync(Guid.NewGuid()));
    }

    [Fact]
    public async Task Role_assignment_preserves_person_identity_and_accumulates_classifications()
    {
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = (await database.CreateService().BootstrapAsync(OwnerRequest)).UserAccountId;
        var admin = database.CreateAdministrationService();
        var customerRole = Assert.Single(await admin.GetRolesAsync(), role => role.Code == "Customer");
        var staffRole = await admin.CreateRoleAsync(new("PayrollStaff", "Payroll Staff", []), ownerId);
        var invite = await admin.CreateUserAsync(new("customer-supplier", "supplier@example.test", "Customer Supplier",
            null, [customerRole.Id]), ownerId);
        var userId = invite.User.Id;
        Guid personId;
        string personCode;
        await using (var db = database.CreateIdentityContext())
        {
            var account = await db.UserAccounts.Include(user => user.Person).SingleAsync(user => user.Id == userId);
            personId = account.PersonId;
            personCode = account.Person.PersonCode;
            account.Person.IsSupplier = true;
            Assert.True(account.Person.IsCustomer);
            Assert.False(account.Person.IsEmployee);
            await db.SaveChangesAsync();
        }

        var promoted = await admin.AssignRolesAsync(userId, new([staffRole.Id]), ownerId);
        Assert.Equal(staffRole.Id, Assert.Single(promoted.RoleIds));
        Assert.True(await admin.IsActiveStaffAsync(userId));
        Assert.Contains(await admin.GetPayrollStaffAsync(), user => user.Id == userId);
        await using (var db = database.CreateIdentityContext())
        {
            var person = await db.Persons.SingleAsync(item => item.Id == personId);
            Assert.True(person.IsEmployee);
            Assert.True(person.IsCustomer);
            Assert.True(person.IsSupplier);
        }

        var demoted = await admin.AssignRolesAsync(userId, new([customerRole.Id]), ownerId);
        Assert.Equal(customerRole.Id, Assert.Single(demoted.RoleIds));
        Assert.False(await admin.IsActiveStaffAsync(userId));
        Assert.DoesNotContain(await admin.GetPayrollStaffAsync(), user => user.Id == userId);

        await using var verification = database.CreateIdentityContext();
        var persisted = await verification.UserAccounts.Include(user => user.Person).SingleAsync(user => user.Id == userId);
        Assert.Equal(personId, persisted.PersonId);
        Assert.Equal(personCode, persisted.Person.PersonCode);
        Assert.True(persisted.Person.IsCustomer);
        Assert.True(persisted.Person.IsEmployee);
        Assert.True(persisted.Person.IsSupplier);
        Assert.Equal(2, await verification.Persons.CountAsync());
    }

    private static UserAccount AddAccount(IdentityDbContext db, string username, int sequence, Guid roleId)
    {
        var now = TimeProvider.System.GetUtcNow();
        var email = $"{username}@example.test";
        var person = new Person { Id = Guid.CreateVersion7(), FullName = username, Email = email, CreatedAtUtc = now };
        db.Persons.Add(person);
        db.Entry(person).Property(row => row.PersonCode).CurrentValue = $"PER-202601-{sequence:D5}";
        var account = new UserAccount
        {
            Id = Guid.CreateVersion7(),
            PersonId = person.Id,
            Person = person,
            Username = username,
            NormalizedUsername = IdentityLoginService.NormalizeIdentifier(username),
            Email = email,
            NormalizedEmail = IdentityLoginService.NormalizeIdentifier(email),
            CreatedAtUtc = now
        };
        db.UserAccounts.Add(account);
        db.UserRoles.Add(new UserRole { UserAccountId = account.Id, RoleId = roleId });
        return account;
    }
}
