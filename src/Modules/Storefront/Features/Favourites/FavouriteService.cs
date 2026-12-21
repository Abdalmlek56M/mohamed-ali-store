using System.Data.Common;
using HardwareStore.Common.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

/// <summary>A signed-in customer's stock-item and ready-build favourites. Host turns the codes into cards.</summary>
public sealed class FavouriteService(IDbContextFactory<StorefrontDbContext> contextFactory, TimeProvider timeProvider)
{
    /// <summary>The account's codes, newest first.</summary>
    public async Task<IReadOnlyList<string>> ListCodesAsync(Guid accountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await ListCodesAsync(db, accountId, cancellationToken);
    }

    /// <summary>Adds one code; a code already saved changes nothing. 409 when the list is full.</summary>
    public async Task AddAsync(Guid accountId, string? itemCode, CancellationToken cancellationToken = default)
    {
        var code = FavouriteRules.Code(itemCode);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockAccountAsync(db, accountId, cancellationToken);
        var saved = db.Favourites.Where(item => item.UserAccountId == accountId);
        if (await saved.AnyAsync(item => item.ItemCode == code, cancellationToken)) return;
        if (await saved.CountAsync(cancellationToken) >= FavouriteRules.Max)
            throw new StorefrontException(409, $"Favourites are limited to {FavouriteRules.Max} items.");
        await InsertAsync(db, accountId, [code], cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task RemoveAsync(Guid accountId, string? itemCode, CancellationToken cancellationToken = default)
    {
        var code = FavouriteRules.Code(itemCode);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockAccountAsync(db, accountId, cancellationToken);
        await db.Favourites.Where(item => item.UserAccountId == accountId && item.ItemCode == code).ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    /// <summary>Adds a guest's local list on sign-in: invalid codes are dropped, duplicates ignored, the list never passes the limit.</summary>
    public async Task MergeAsync(Guid accountId, IEnumerable<string?> itemCodes, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockAccountAsync(db, accountId, cancellationToken);
        await MergeAsync(db, accountId, itemCodes, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    /// <summary>Moves a merged account's favourites to the account that was kept; safe to run again.</summary>
    public async Task MoveAsync(Guid sourceId, Guid targetId, DbTransaction? shared = null, CancellationToken cancellationToken = default)
    {
        if (sourceId == targetId) return;
        await using var db = await contextFactory.CreateEnlistedAsync(shared, cancellationToken);
        await using var transaction = shared is null ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        foreach (var accountId in new[] { sourceId, targetId }.Order())
            await LockAccountAsync(db, accountId, cancellationToken);
        var sourceCodes = await ListCodesAsync(db, sourceId, cancellationToken);
        await MergeAsync(db, targetId, sourceCodes, cancellationToken);
        await db.Favourites.Where(item => item.UserAccountId == sourceId).ExecuteDeleteAsync(cancellationToken);
        if (transaction is not null) await transaction.CommitAsync(cancellationToken);
    }

    private static Task<List<string>> ListCodesAsync(StorefrontDbContext db, Guid accountId, CancellationToken cancellationToken) =>
        db.Favourites.AsNoTracking().Where(item => item.UserAccountId == accountId)
            .OrderByDescending(item => item.CreatedAtUtc).ThenBy(item => item.ItemCode)
            .Select(item => item.ItemCode).ToListAsync(cancellationToken);

    private async Task MergeAsync(StorefrontDbContext db, Guid accountId, IEnumerable<string?> itemCodes, CancellationToken cancellationToken)
    {
        var saved = await ListCodesAsync(db, accountId, cancellationToken);
        var codes = FavouriteRules.NewCodes(itemCodes, saved);
        if (codes.Count > 0) await InsertAsync(db, accountId, [.. codes], cancellationToken);
    }

    // Serialize capacity checks and writes even when the account has no favourite rows yet.
    private static Task LockAccountAsync(StorefrontDbContext db, Guid accountId, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({accountId}::text, 91210))", cancellationToken);

    private Task InsertAsync(StorefrontDbContext db, Guid accountId, string[] codes, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        return db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO favourites (user_account_id, item_code, created_at_utc) SELECT {accountId}, code, {now} FROM unnest({codes}) AS code ON CONFLICT DO NOTHING",
            cancellationToken);
    }
}
