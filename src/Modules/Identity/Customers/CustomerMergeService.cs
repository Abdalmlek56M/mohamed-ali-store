using System.Data.Common;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HardwareStore.Modules.Identity;

/// <summary>
/// Lock and validate both accounts before Host moves any records. The identity changes, transfers and
/// security audit all commit together, including when two admins select different destinations.
/// </summary>
public sealed class CustomerMergeService(
    IDbContextFactory<IdentityDbContext> contextFactory,
    ISecurityAuditTransactionWriter auditWriter,
    TimeProvider timeProvider)
{
    public async Task MergeAsync(Guid targetId, Guid sourceId, Guid actorId,
        Func<DbTransaction, CancellationToken, Task<CustomerMergeCounts>> moveRecords,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        // Role and restriction changes take an exclusive lock on this state before updating an account.
        // Shared readers may still merge unrelated pairs concurrently.
        await db.Database.ExecuteSqlRawAsync("SELECT 1 FROM authorization_state WHERE id = 1 FOR SHARE", cancellationToken);
        Guid[] ids = [targetId, sourceId];
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM user_accounts WHERE id = ANY({ids}) ORDER BY id FOR UPDATE", cancellationToken);
        var (target, source) = await LoadAsync(db, targetId, sourceId, cancellationToken);
        CustomerMergeRules.EnsureCanMerge(Party(target), Party(source));
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        if (source.Person.IsSupplier)
            throw new IdentityException(409, "Keep the account associated with the supplier.", "CUSTOMER_MERGE_SUPPLIER_SOURCE");
        var restrictions = await db.AccountRestrictions.AsNoTracking()
            .Where(item => item.UserAccountId == sourceId && item.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);
        if (restrictions.Any(item => AccountRestrictionService.IsActive(item, now)))
            throw new IdentityException(409, "An active restriction prevents closing this account.", "CUSTOMER_MERGE_ACTIVE_RESTRICTION");

        var moved = await moveRecords(transaction.GetDbTransaction(), cancellationToken);
        var notifications = await db.UserNotifications.Where(item => item.UserAccountId == sourceId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.UserAccountId, targetId), cancellationToken);
        var addresses = await MoveAddressesAsync(db, targetId, sourceId, cancellationToken);
        var googleMoved = await MoveGoogleLinkAsync(db, targetId, sourceId, cancellationToken);
        if (string.IsNullOrWhiteSpace(target.Person.PhoneNumber)) target.Person.PhoneNumber = source.Person.PhoneNumber;
        target.Person.CustomerNote = CustomerMergeRules.CombineNotes(target.Person.CustomerNote, source.Person.CustomerNote, source.Person.PersonCode);
        source.IsActive = false;
        source.MergedIntoAccountId = targetId;
        source.AuthorizationVersion++;
        await db.AuthSessions.Where(session => session.UserAccountId == sourceId && session.RevokedAtUtc == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(session => session.RevokedAtUtc, now)
                .SetProperty(session => session.RevokeReason, "AccountMerged")
                .SetProperty(session => session.RowVersion, session => session.RowVersion + 1), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await auditWriter.WriteAsync(new SecurityAuditEntry("Customer.Merged", "Succeeded", "User",
                ActorUserAccountId: actorId, SubjectUserAccountId: targetId,
                SafeMetadata: JsonSerializer.Serialize(new
                {
                    sourceAccountId = sourceId, targetAccountId = targetId, moved.Orders, moved.Warranties, moved.Requests,
                    moved.SavedBuilds, addresses, googleMoved, notifications
                })),
            db.Database.GetDbConnection(), transaction.GetDbTransaction(), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    /// <summary>The source's default address loses its flag when the target already has a default (one default per account).</summary>
    private static async Task<int> MoveAddressesAsync(IdentityDbContext db, Guid targetId, Guid sourceId, CancellationToken cancellationToken)
    {
        var clearDefault = await db.CustomerAddresses.AnyAsync(address => address.UserAccountId == targetId && address.IsDefault && !address.IsDeleted, cancellationToken);
        var addresses = await db.CustomerAddresses.Where(address => address.UserAccountId == sourceId).ToListAsync(cancellationToken);
        var moved = 0;
        foreach (var address in addresses)
        {
            var changed = false;
            if (clearDefault && address.IsDefault)
            {
                address.IsDefault = false;
                changed = true;
            }
            if (!address.IsDeleted)
            {
                address.UserAccountId = targetId;
                moved++;
                changed = true;
            }
            if (changed) address.RowVersion++;
        }
        return moved;
    }

    /// <summary>The Google link moves only when the target has none; otherwise the source's link is dropped.</summary>
    private static async Task<bool> MoveGoogleLinkAsync(IdentityDbContext db, Guid targetId, Guid sourceId, CancellationToken cancellationToken)
    {
        var targetHasLink = await db.ExternalLogins.AnyAsync(link => link.UserAccountId == targetId && link.Provider == Authentication.GoogleSignInService.Provider, cancellationToken);
        var sourceLinks = await db.ExternalLogins.Where(link => link.UserAccountId == sourceId && link.Provider == Authentication.GoogleSignInService.Provider).ToListAsync(cancellationToken);
        if (sourceLinks.Count == 0) return false;
        if (targetHasLink)
        {
            db.ExternalLogins.RemoveRange(sourceLinks);
            return false;
        }
        foreach (var link in sourceLinks) link.UserAccountId = targetId;
        return true;
    }

    private static async Task<(UserAccount Target, UserAccount Source)> LoadAsync(IdentityDbContext db, Guid targetId, Guid sourceId,
        CancellationToken cancellationToken)
    {
        var accounts = await db.UserAccounts.Include(account => account.Person).Include(account => account.UserRoles).ThenInclude(userRole => userRole.Role)
            .Where(account => account.Id == targetId || account.Id == sourceId).ToListAsync(cancellationToken);
        var target = accounts.SingleOrDefault(account => account.Id == targetId) ?? throw new IdentityException(404, "Customer was not found.");
        var source = accounts.SingleOrDefault(account => account.Id == sourceId) ?? throw new IdentityException(404, "The account to merge was not found.");
        return (target, source);
    }

    private static MergeParty Party(UserAccount account) => new(account.Id, CustomerAccounts.IsCustomer(account.UserRoles.Select(userRole => userRole.Role.Code)),
        account.IsActive, account.MergedIntoAccountId);
}
