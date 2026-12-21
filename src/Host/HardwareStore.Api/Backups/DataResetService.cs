using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Catalog;

/// <summary>What a reset did: the sections, the backup taken first and how many rows went.</summary>
public sealed record DataResetResult(IReadOnlyList<string> Sections, Guid BackupRunId, int RowsDeleted);

/// <summary>
/// The owner data reset. A successful backup (trigger BeforeReset) is taken first; if it cannot be, nothing is deleted.
/// Each module then clears its own tables (one transaction per module), the private photos that belonged to the business data
/// are removed, and the reset is audited. Staff, settings, catalog, audit logs and public-code sequences are never touched.
/// </summary>
public sealed class DataResetService(
    IEnumerable<IDataResetSource> sources,
    DataResetDependencies dependencies,
    BackupService backups,
    ICatalogMediaStorage storage,
    ISecurityAuditWriter audit)
{
    public const string ResetEvent = "System.DataReset";

    public async Task<DataResetResult> ResetAsync(IReadOnlyCollection<string>? requested, string? confirm, Guid actorId, CancellationToken cancellationToken)
    {
        var sections = DataResetRules.Validate(requested, confirm);
        (await dependencies.ReadAsync(cancellationToken)).Validate(sections);
        var backup = await backups.RunAsync(BackupTrigger.BeforeReset, actorId, cancellationToken);
        if (backup.Status != BackupStatus.Succeeded)
            throw new DataResetException(409, "The backup before the reset failed, so nothing was deleted.");

        var ordered = DataResetRules.All.Where(sections.Contains).ToList();
        try
        {
            // The backup can take minutes. Never trust the browser's earlier snapshot.
            (await dependencies.ReadAsync(cancellationToken)).Validate(sections);
            var rows = 0;
            // Re-evaluate media references only after the selected content has been removed.
            foreach (var source in sources.OrderBy(source => source is ContentMediaDataReset))
                rows += await source.ResetAsync(sections, cancellationToken);
            if (sections.Contains(DataResetRules.Orders) || sections.Contains(DataResetRules.Finance))
                await DeletePrivatePhotosAsync(sections, cancellationToken);
            await WriteAuditAsync("Succeeded", actorId, ordered, backup.Id, rows, null, cancellationToken);
            return new DataResetResult(ordered, backup.Id, rows);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            await WriteAuditAsync("Failed", actorId, ordered, backup.Id, 0, exception.GetType().Name, CancellationToken.None);
            throw;
        }
    }

    /// <summary>Removes private files belonging to the sections being reset (request photos for orders, expense receipts for finance).</summary>
    private async Task DeletePrivatePhotosAsync(IReadOnlySet<string> sections, CancellationToken cancellationToken)
    {
        var clearOrders = sections.Contains(DataResetRules.Orders);
        var clearFinance = sections.Contains(DataResetRules.Finance);
        foreach (var file in await storage.ListFilesAsync(cancellationToken))
        {
            if (!CatalogMediaKeys.IsPrivate(file.StorageKey)) continue;
            var isReceipt = file.StorageKey.StartsWith("private/receipts/", StringComparison.OrdinalIgnoreCase)
                            || file.StorageKey.Contains("/receipts/", StringComparison.OrdinalIgnoreCase);
            var isRequest = file.StorageKey.StartsWith("private/requests/", StringComparison.OrdinalIgnoreCase)
                            || file.StorageKey.Contains("/requests/", StringComparison.OrdinalIgnoreCase)
                            || file.StorageKey.StartsWith("private/order-receipts/", StringComparison.OrdinalIgnoreCase)
                            || file.StorageKey.Contains("/order-receipts/", StringComparison.OrdinalIgnoreCase);
            if (isReceipt && clearFinance) await storage.DeleteStorageKeyAsync(file.StorageKey, cancellationToken);
            else if (isRequest && clearOrders) await storage.DeleteStorageKeyAsync(file.StorageKey, cancellationToken);
        }
    }

    private Task WriteAuditAsync(string outcome, Guid actorId, IReadOnlyList<string> sections, Guid backupRunId, int rows, string? error,
        CancellationToken cancellationToken) =>
        audit.WriteAsync(new SecurityAuditEntry(ResetEvent, outcome, "User", actorId,
            SafeMetadata: JsonSerializer.Serialize(new { sections, backupRunId, rows, error })), cancellationToken);
}
