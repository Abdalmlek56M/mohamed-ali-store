using System.Text.Json.Nodes;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace HardwareStore.Common.Infrastructure.Audit;

/// <summary>
/// Restores the allowlisted fields of one entity kind over its own context: reads the current values, writes earlier ones back
/// through normal tracking (so the interceptor logs the restore) and bumps the row version when the kind has one.
/// </summary>
public sealed class DbContextAuditRestoreTarget<TContext, TEntity> : IAuditRestoreTarget
    where TContext : DbContext
    where TEntity : class
{
    private const string RowVersion = "RowVersion";
    private readonly IDbContextFactory<TContext> factory;
    private readonly Func<TContext, TEntity, CancellationToken, Task>? validate;

    public DbContextAuditRestoreTarget(IDbContextFactory<TContext> factory, IReadOnlyCollection<string> restorableFields,
        Func<TContext, TEntity, CancellationToken, Task>? validate = null)
    {
        this.factory = factory;
        this.validate = validate;
        RestorableFields = restorableFields;
        using var context = factory.CreateDbContext();
        var type = context.Model.FindEntityType(typeof(TEntity)) ?? throw new InvalidOperationException($"{typeof(TEntity).Name} is not part of the model.");
        Module = typeof(TContext).Name.Replace("DbContext", string.Empty, StringComparison.Ordinal);
        Entity = type.GetTableName()!;
        var unknown = restorableFields.FirstOrDefault(field => type.FindProperty(field) is null);
        if (unknown is not null) throw new InvalidOperationException($"{typeof(TEntity).Name} has no field {unknown}.");
    }

    public string Module { get; }
    public string Entity { get; }
    public IReadOnlyCollection<string> RestorableFields { get; }

    public async Task<IReadOnlyDictionary<string, JsonNode?>?> ReadCurrentAsync(string entityId, CancellationToken cancellationToken = default)
    {
        await using var context = await factory.CreateDbContextAsync(cancellationToken);
        var entity = await FindAsync(context, entityId, cancellationToken);
        if (entity is null) return null;
        var entry = context.Entry(entity);
        return RestorableFields.ToDictionary(field => field, field => AuditValues.ToJson(entry.Property(field).Metadata, entry.Property(field).CurrentValue));
    }

    public async Task ApplyAsync(string entityId, IReadOnlyDictionary<string, JsonNode?> values, CancellationToken cancellationToken = default)
    {
        await using var context = await factory.CreateDbContextAsync(cancellationToken);
        var entity = await FindAsync(context, entityId, cancellationToken) ?? throw new AuditException(404, "The record no longer exists.");
        await ApplyAndSaveAsync(context, entity, values, cancellationToken);
    }

    public async Task RestoreAsync(string entityId, IReadOnlyList<AuditFieldChange> restorable, CancellationToken cancellationToken = default)
    {
        await using var context = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var keyValue = ParseKey(context, entityId);
            if (keyValue is null)
                throw new AuditException(404, "The record no longer exists.");
            await LockRowAsync(context, keyValue, cancellationToken);
            var entity = await context.Set<TEntity>().FindAsync([keyValue], cancellationToken)
                ?? throw new AuditException(404, "The record no longer exists.");
            var entry = context.Entry(entity);
            var current = RestorableFields.ToDictionary(
                field => field,
                field => AuditValues.ToJson(entry.Property(field).Metadata, entry.Property(field).CurrentValue));
            AuditRules.EnsureUnchangedSince(restorable, current);
            var values = restorable.ToDictionary(change => change.Field, change => change.Before);
            await ApplyAndSaveAsync(context, entity, values, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch
        {
            await transaction.RollbackAsync(CancellationToken.None);
            throw;
        }
    }

    private async Task ApplyAndSaveAsync(
        TContext context,
        TEntity entity,
        IReadOnlyDictionary<string, JsonNode?> values,
        CancellationToken cancellationToken)
    {
        var entry = context.Entry(entity);
        foreach (var (field, json) in values)
            entry.Property(field).CurrentValue = AuditValues.FromJson(entry.Property(field).Metadata, json);
        if (entry.Metadata.FindProperty(RowVersion) is { } version)
            entry.Property(RowVersion).CurrentValue = Convert.ChangeType((Convert.ToInt64(entry.Property(RowVersion).CurrentValue) + 1), version.ClrType);
        if (validate is not null)
            await validate(context, entity, cancellationToken);
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new AuditException(409, "The record changed since this entry.");
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.CheckViolation })
        {
            throw new AuditException(409, "An earlier value is no longer allowed, because another record uses it now.");
        }
    }

    private static async Task LockRowAsync(TContext context, object keyValue, CancellationToken cancellationToken)
    {
        var entityType = context.Model.FindEntityType(typeof(TEntity))!;
        var table = ValidateIdentifier(entityType.GetTableName()!);
        var pkColumn = ValidateIdentifier(entityType.FindPrimaryKey()!.Properties.Single().GetColumnName());
        var connection = context.Database.GetDbConnection();
        await using var command = connection.CreateCommand();
        command.Transaction = context.Database.CurrentTransaction?.GetDbTransaction();
        command.CommandText = "SELECT 1 FROM \"" + table + "\" WHERE \"" + pkColumn + "\" = @key FOR UPDATE";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "key";
        parameter.Value = keyValue;
        command.Parameters.Add(parameter);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private static string ValidateIdentifier(string identifier)
    {
        if (string.IsNullOrEmpty(identifier) || !identifier.All(ch => char.IsAsciiLetterOrDigit(ch) || ch == '_'))
            throw new InvalidOperationException($"Unsupported SQL identifier '{identifier}'.");
        return identifier;
    }

    private static object? ParseKey(TContext context, string entityId)
    {
        var key = context.Model.FindEntityType(typeof(TEntity))!.FindPrimaryKey()!.Properties.Single();
        if (key.ClrType == typeof(Guid))
            return Guid.TryParse(entityId, out var guid) ? guid : null;
        try
        {
            return Convert.ChangeType(entityId, key.ClrType, System.Globalization.CultureInfo.InvariantCulture);
        }
        catch
        {
            return null;
        }
    }

    private static async Task<TEntity?> FindAsync(TContext context, string entityId, CancellationToken cancellationToken)
    {
        var value = ParseKey(context, entityId);
        return value is null ? null : await context.Set<TEntity>().FindAsync([value], cancellationToken);
    }
}
