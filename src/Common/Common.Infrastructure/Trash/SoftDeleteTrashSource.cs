using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Common.Infrastructure.Trash;

/// <summary>
/// The shared trash mechanics of one soft-deletable entity: list, restore, purge and purge-expired. A module's source
/// supplies the kind, the label, its 404 and, when needed, the checks around restore and the cleanup around purge.
/// </summary>
public abstract class SoftDeleteTrashSource<TContext, TEntity>(IDbContextFactory<TContext> contextFactory)
    : ITrashSource
    where TContext : DbContext
    where TEntity : class, ISoftDeletable
{
    private const int MaxListed = 500;

    public abstract string Kind { get; }

    protected abstract DbSet<TEntity> Set(TContext db);

    protected abstract string Label(TEntity item);

    protected abstract AppException NotFound();

    /// <summary>Throws (for example a 409) when the item cannot come back.</summary>
    protected virtual Task EnsureCanRestoreAsync(TContext db, TEntity item, CancellationToken cancellationToken) => Task.CompletedTask;

    protected virtual Task AfterRestoreAsync(TEntity item, CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Only delete physical files once the database has committed the purge.</summary>
    protected virtual Task AfterPurgeAsync(TEntity item, CancellationToken cancellationToken) => Task.CompletedTask;

    public async Task<IReadOnlyList<TrashItem>> ListAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await Trashed(db).AsNoTracking().OrderByDescending(item => item.DeletedAtUtc).Take(MaxListed)
            .ToListAsync(cancellationToken);
        return rows.Select(item => new TrashItem(item.Id, Label(item), item.DeletedAtUtc!.Value, item.DeletedByUserId)).ToList();
    }

    public async Task RestoreAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await Trashed(db).SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw NotFound();
        await EnsureCanRestoreAsync(db, item, cancellationToken);
        TrashRules.Restore(item);
        await db.SaveChangesAsync(cancellationToken);
        await AfterRestoreAsync(item, cancellationToken);
    }

    public async Task PurgeAsync(Guid id, CancellationToken cancellationToken = default, Func<Guid, Task>? onCommitted = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, cancellationToken);
        var item = await Trashed(db).SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw NotFound();
        Set(db).Remove(item);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        if (onCommitted is not null) await onCommitted(id);
        await AfterPurgeAsync(item, CancellationToken.None);
    }

    public async Task<IReadOnlyList<Guid>> PurgeExpiredAsync(DateTimeOffset before, CancellationToken cancellationToken = default,
        Func<Guid, Task>? onCommitted = null)
    {
        const int batchSize = 100;
        var ids = new List<Guid>();
        var errors = new List<Exception>();
        while (true)
        {
            var batch = await DeleteBatchAsync(before, batchSize, cancellationToken);
            foreach (var item in batch)
            {
                ids.Add(item.Id);
                try
                {
                    if (onCommitted is not null) await onCommitted(item.Id);
                    await AfterPurgeAsync(item, CancellationToken.None);
                }
                catch (Exception error) { errors.Add(error); }
            }
            if (errors.Count != 0) throw new AggregateException("Trash post-commit work failed.", errors);
            if (batch.Count < batchSize) return ids;
        }
    }

    private async Task<List<TEntity>> DeleteBatchAsync(DateTimeOffset before, int size, CancellationToken ct)
    {
        await using var db = await contextFactory.CreateDbContextAsync(ct);
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var batch = await Trashed(db).Where(item => item.DeletedAtUtc < before)
            .OrderBy(item => item.DeletedAtUtc).ThenBy(item => item.Id).Take(size).ToListAsync(ct);
        if (batch.Count == 0) return batch;
        Set(db).RemoveRange(batch);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return batch;
    }

    private IQueryable<TEntity> Trashed(TContext db) =>
        Set(db).IgnoreQueryFilters().Where(item => item.DeletedAtUtc != null);
}
