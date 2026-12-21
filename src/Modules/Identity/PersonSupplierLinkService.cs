using HardwareStore.Common.Domain;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Identity;

/// <summary>Read-only snapshot of an Identity person used when reviewing or confirming a DEC-15 seller-to-person link.</summary>
public sealed record PersonLinkSnapshot(
    Guid PersonId,
    string PersonCode,
    string FullName,
    string? PhoneNumber,
    string? NormalizedPhone,
    bool IsCustomer,
    bool IsSupplier,
    bool IsEmployee,
    bool IsActive,
    bool HasLoginAccount);

public sealed record SupplierSalePerson(Guid Id, Guid? ActiveAccountId);

/// <summary>
/// Supports DEC-15 optional seller-to-person linking inside Identity without auto-merging, without creating login accounts or roles,
/// and while keeping person flags strictly additive (DEC-09).
/// </summary>
public sealed class PersonSupplierLinkService(
    IDbContextFactory<IdentityDbContext> contextFactory,
    TimeProvider timeProvider,
    TimeZoneInfo businessTimeZone)
{
    public async Task<SupplierSalePerson?> GetActiveSalePersonAsync(Guid personId, CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Persons.AsNoTracking()
            .Where(person => person.Id == personId && person.IsActive && person.IsSupplier)
            .Select(person => new SupplierSalePerson(person.Id,
                person.UserAccount != null && person.UserAccount.IsActive && person.UserAccount.MergedIntoAccountId == null
                    ? person.UserAccount.Id : null))
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>Targeted candidate lookup for a single seller (avoids scanning all active people in Identity).</summary>
    public async Task<IReadOnlyList<PersonLinkSnapshot>> FindCandidatesForSellerAsync(string sellerName, string normalizedPhone,
        Guid? linkedPersonId, CancellationToken cancellationToken = default)
    {
        var trimmedName = sellerName.Trim();
        var digits = string.Concat(normalizedPhone.Where(char.IsAsciiDigit));
        var last9 = digits.Length >= 9 ? digits[^9..] : digits;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Persons.AsNoTracking()
            .Where(p => p.UserAccount == null || p.UserAccount.MergedIntoAccountId == null)
            .Where(p => (linkedPersonId != null && p.Id == linkedPersonId)
                || (p.IsActive && (
                    (p.PhoneNumber != null && (p.PhoneNumber == normalizedPhone || (last9.Length >= 9 && p.PhoneNumber.Contains(last9))))
                    || EF.Functions.ILike(p.FullName, LikePattern.Escaped(trimmedName), LikePattern.Escape))))
            .Select(p => new
            {
                p.Id,
                p.PersonCode,
                p.FullName,
                p.PhoneNumber,
                p.IsCustomer,
                p.IsSupplier,
                p.IsEmployee,
                p.IsActive,
                HasLoginAccount = p.UserAccount != null
            })
            .ToListAsync(cancellationToken);
        return rows.Select(p => new PersonLinkSnapshot(
            p.Id, p.PersonCode, p.FullName, p.PhoneNumber,
            EgyptMobile.TryNormalize(p.PhoneNumber, out var mobile) ? mobile : null,
            p.IsCustomer, p.IsSupplier, p.IsEmployee, p.IsActive, p.HasLoginAccount)).ToList();
    }

    /// <summary>Compensating cleanup if creating a brand-new supplier-only Person succeeded but linking the Seller failed.</summary>
    public async Task DeactivateOrphanSupplierPersonAsync(Guid personId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var person = await db.Persons.Include(p => p.UserAccount)
            .SingleOrDefaultAsync(p => p.Id == personId, cancellationToken);
        if (person is null || person.UserAccount is not null || person.IsCustomer || person.IsEmployee) return;
        person.IsActive = false;
        person.IsSupplier = false;
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<PersonLinkSnapshot>> ListPeopleForSupplierReviewAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Persons.AsNoTracking()
            .Where(p => p.IsActive && (p.UserAccount == null || p.UserAccount.MergedIntoAccountId == null))
            .Select(p => new
            {
                p.Id,
                p.PersonCode,
                p.FullName,
                p.PhoneNumber,
                p.IsCustomer,
                p.IsSupplier,
                p.IsEmployee,
                p.IsActive,
                HasLoginAccount = p.UserAccount != null
            })
            .ToListAsync(cancellationToken);
        return rows.Select(p => new PersonLinkSnapshot(
            p.Id, p.PersonCode, p.FullName, p.PhoneNumber,
            EgyptMobile.TryNormalize(p.PhoneNumber, out var mobile) ? mobile : null,
            p.IsCustomer, p.IsSupplier, p.IsEmployee, p.IsActive, p.HasLoginAccount)).ToList();
    }

    public async Task<PersonLinkSnapshot> GetPersonAsync(Guid personId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var person = await db.Persons.AsNoTracking()
            .Where(p => p.Id == personId && (p.UserAccount == null || p.UserAccount.MergedIntoAccountId == null))
            .Select(p => new
            {
                p.Id,
                p.PersonCode,
                p.FullName,
                p.PhoneNumber,
                p.IsCustomer,
                p.IsSupplier,
                p.IsEmployee,
                p.IsActive,
                HasLoginAccount = p.UserAccount != null
            })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new IdentityException(404, "Person was not found.");
        return new PersonLinkSnapshot(
            person.Id, person.PersonCode, person.FullName, person.PhoneNumber,
            EgyptMobile.TryNormalize(person.PhoneNumber, out var mobile) ? mobile : null,
            person.IsCustomer, person.IsSupplier, person.IsEmployee, person.IsActive, person.HasLoginAccount);
    }

    /// <summary>Marks an existing active person as a supplier additively without touching customer/employee flags or creating a login account.</summary>
    public async Task<PersonLinkSnapshot> MarkAsSupplierAsync(Guid personId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        // Serialize with closing the same login during a customer merge, then reload its current owner.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM user_accounts WHERE person_id = {personId} FOR UPDATE", cancellationToken);
        var person = await db.Persons.Include(p => p.UserAccount)
            .SingleOrDefaultAsync(p => p.Id == personId, cancellationToken)
            ?? throw new IdentityException(404, "Person was not found.");
        if (!person.IsActive || person.UserAccount?.MergedIntoAccountId is not null)
            throw new IdentityException(409, "Cannot link a seller to an inactive person.");
        if (!person.IsSupplier)
        {
            person.IsSupplier = true;
            await db.SaveChangesAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return new PersonLinkSnapshot(
            person.Id, person.PersonCode, person.FullName, person.PhoneNumber,
            EgyptMobile.TryNormalize(person.PhoneNumber, out var mobile) ? mobile : null,
            person.IsCustomer, person.IsSupplier, person.IsEmployee, person.IsActive, person.UserAccount is not null);
    }

    /// <summary>Creates a new Person with IsSupplier=true and NO UserAccount or roles (explicit manual choice only).</summary>
    public async Task<PersonLinkSnapshot> CreateSupplierPersonAsync(string fullName, string? phoneNumber, CancellationToken cancellationToken = default)
    {
        var cleanName = fullName?.Trim() ?? string.Empty;
        if (cleanName.Length == 0)
            throw new IdentityException(400, "Person full name is required.");
        if (cleanName.Length > 200)
            cleanName = cleanName[..200];

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var generator = new PersonCodeGenerator(db, timeProvider, businessTimeZone);
        var created = await generator.CreatePersonAsync(new Person
        {
            Id = Guid.CreateVersion7(),
            FullName = cleanName,
            PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber.Trim(),
            IsCustomer = false,
            IsSupplier = true,
            IsEmployee = false,
            IsActive = true
        }, cancellationToken);

        return new PersonLinkSnapshot(
            created.Id, created.PersonCode, created.FullName, created.PhoneNumber,
            EgyptMobile.TryNormalize(created.PhoneNumber, out var mobile) ? mobile : null,
            created.IsCustomer, created.IsSupplier, created.IsEmployee, created.IsActive, HasLoginAccount: false);
    }
}
