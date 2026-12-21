using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Protects user profile avatars (<c>avatars/*.webp</c>) from catalog media orphan cleanup and deletion.
/// </summary>
public sealed class IdentityMediaReferenceGuard(IDbContextFactory<IdentityDbContext> contextFactory)
    : IMediaReferenceGuard
{
    public async Task<IReadOnlyList<MediaReferenceInfo>> FindReferencesAsync(
        string storageKey,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storageKey)) return [];
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var accounts = await db.UserAccounts.AsNoTracking()
            .Where(account => account.AvatarStorageKey == storageKey)
            .OrderBy(account => account.CreatedAtUtc)
            .Take(25)
            .Select(account => new { account.Id })
            .ToListAsync(cancellationToken);
        return accounts
            .Select(account => new MediaReferenceInfo("Identity", "UserAccount", account.Id, "A user profile avatar uses this image."))
            .ToList();
    }

    public async Task<IReadOnlyCollection<string>> GetReferencedKeysAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var keys = await db.UserAccounts.AsNoTracking()
            .Where(account => account.AvatarStorageKey != null)
            .Select(account => account.AvatarStorageKey!)
            .Distinct()
            .ToListAsync(cancellationToken);
        return keys.Where(key => !string.IsNullOrWhiteSpace(key)).ToList();
    }
}
