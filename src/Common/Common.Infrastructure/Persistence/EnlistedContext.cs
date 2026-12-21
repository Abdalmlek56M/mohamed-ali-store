using System.Data.Common;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Common.Infrastructure.Persistence;

/// <summary>Use a module's normal context and interceptors on a transaction owned by the caller.</summary>
public static class EnlistedContext
{
    public static async Task<T> CreateEnlistedAsync<T>(this IDbContextFactory<T> factory,
        DbTransaction? transaction, CancellationToken ct) where T : DbContext
    {
        var db = await factory.CreateDbContextAsync(ct);
        if (transaction is null) return db;
        try
        {
            db.Database.SetDbConnection(transaction.Connection
                ?? throw new InvalidOperationException("The shared transaction has ended."), contextOwnsConnection: false);
            await db.Database.UseTransactionAsync(transaction, ct);
            return db;
        }
        catch
        {
            await db.DisposeAsync();
            throw;
        }
    }
}
