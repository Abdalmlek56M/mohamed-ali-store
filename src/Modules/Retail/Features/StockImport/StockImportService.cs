using System.Security.Cryptography;
using HardwareStore.Common.Infrastructure.Export;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Opening-stock import: the owner fills the Excel template and imports it in one go. A dry run only reports each row;
/// the real import is all-or-nothing in one transaction and refuses a file that was already imported (same SHA-256).
/// </summary>
public sealed class StockImportService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private static readonly ReceiptSource ImportSource = new(SourceName: null, SourceType: "Import", PurchaseKind: null, PurchaseDate: null);

    public static byte[] BuildTemplate(string exampleCategory) => XlsxExportWriter.Write(StockImportRules.Template(exampleCategory));

    public static StockImportResult DryRun(StockImportFile file, StockImportLookups lookups) => Summarize(Parse(file, lookups), imported: false, items: null);

    public async Task<StockImportResult> DryRunAsync(StockImportFile file, StockImportLookups lookups, CancellationToken cancellationToken = default)
    {
        var rows = Parse(file, lookups);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        rows = await FlagExistingSerialsAsync(db, rows, cancellationToken);
        return Summarize(rows, imported: false, items: null);
    }

    public async Task<StockImportResult> ImportAsync(StockImportFile file, StockImportLookups lookups, Guid actorId, CancellationToken cancellationToken = default)
    {
        var rows = Parse(file, lookups);
        if (rows.Any(row => row.Errors.Count > 0))
            throw new RetailException(400, "Some rows have errors and nothing was imported. Fix the file and try again.", RowErrors(rows));
        var sha256 = Convert.ToHexStringLower(SHA256.HashData(file.Content));
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (await db.StockImports.AnyAsync(import => import.Sha256 == sha256, cancellationToken))
            throw new RetailException(409, "This file has already been imported.");
        await EnsureSerialsAreFreeInDbAsync(db, rows, cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var items = new List<StockItem>();
            foreach (var row in rows)
                items.AddRange(await StockItemFactory.CreateAsync(db, row.Line!, ImportSource, receiptId: null, now, cancellationToken));
            db.StockImports.Add(new StockImport
            {
                Id = Guid.CreateVersion7(),
                Sha256 = sha256,
                FileName = file.FileName.Length > 200 ? file.FileName[..200] : file.FileName,
                RowCount = rows.Count,
                ItemCount = items.Count,
                ImportedByUserAccountId = actorId,
                ImportedAtUtc = now
            });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex) when (ex.IsUniqueViolation())
            {
                throw new RetailException(409, "This file has already been imported.");
            }
            await transaction.CommitAsync(cancellationToken);
            return Summarize(rows, imported: true, [.. items.Select(item => new StockImportedItem(item.Code, item.Slug, item.ModelName))]);
        }
        catch
        {
            await transaction.RollbackQuietlyAsync();
            throw;
        }
    }

    /// <summary>Checks the file's size, type, header and row count, then parses every non-blank data row.</summary>
    private static List<StockImportRow> Parse(StockImportFile file, StockImportLookups lookups)
    {
        if (!file.FileName.EndsWith(StockImportRules.FileExtension, StringComparison.OrdinalIgnoreCase))
            throw new RetailException(400, "The file must be an Excel (.xlsx) workbook.");
        if (file.Content.Length is 0 or > StockImportRules.MaxFileBytes)
            throw new RetailException(400, "The file must be smaller than 2 MB.");
        IReadOnlyList<IReadOnlyList<string>> sheet;
        try
        {
            sheet = XlsxImportReader.ReadFirstSheet(file.Content);
        }
        catch (XlsxReadException)
        {
            throw new RetailException(400, "The file is not a valid Excel (.xlsx) workbook.");
        }
        var (indexes, missing) = StockImportRules.MapHeader(sheet.Count > 0 ? sheet[0] : []);
        if (missing.Count > 0)
        {
            var missingColumns = string.Join(", ", missing);
            throw new RetailException(400, $"Missing required columns in the first row: {missingColumns}. Use the template.");
        }
        var rows = new List<StockImportRow>();
        for (var index = 1; index < sheet.Count; index++)
            if (sheet[index].Any(cell => cell.Length > 0)) rows.Add(StockImportRules.ParseRow(index + 1, sheet[index], indexes, lookups));
        if (rows.Count == 0) throw new RetailException(400, "The file contains no data rows.");
        if (rows.Count > StockImportRules.MaxDataRows)
            throw new RetailException(400, $"The file has more than {StockImportRules.MaxDataRows} rows. Split it into smaller files.");
        rows = FlagDuplicateSerialsInFile(rows);
        var itemsToCreate = rows.Sum(row => row.ItemsToCreate);
        if (itemsToCreate > StockImportRules.MaxItems)
            throw new RetailException(400, $"The file would create {itemsToCreate} items, which exceeds the limit of {StockImportRules.MaxItems}. Split it into smaller files.");
        return rows;
    }

    private static List<StockImportRow> FlagDuplicateSerialsInFile(List<StockImportRow> rows)
    {
        var firstRowBySerial = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var updated = new List<StockImportRow>(rows.Count);
        foreach (var row in rows)
        {
            var serial = row.Line?.SerialNumber?.Trim();
            if (!string.IsNullOrEmpty(serial) && !firstRowBySerial.TryAdd(serial, row.Row))
            {
                var errors = row.Errors.Concat([$"الرقم التسلسلي «{serial}» مكرر داخل الملف (ظهر سابقًا في الصف {firstRowBySerial[serial]})"]).ToList();
                updated.Add(row with { Errors = errors, ItemsToCreate = 0, Line = null });
            }
            else
            {
                updated.Add(row);
            }
        }
        return updated;
    }

    private static async Task<List<StockImportRow>> FlagExistingSerialsAsync(RetailDbContext db, List<StockImportRow> rows, CancellationToken cancellationToken)
    {
        var serials = rows.Select(r => r.Line?.SerialNumber?.Trim()).Where(s => !string.IsNullOrEmpty(s)).Select(s => s!.ToLowerInvariant()).Distinct().ToList();
        if (serials.Count == 0) return rows;
        var existing = (await db.Units.AsNoTracking()
            .Where(u => u.SerialNumber != null && serials.Contains(u.SerialNumber.ToLower()))
            .Select(u => u.SerialNumber!)
            .ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (existing.Count == 0) return rows;
        return [.. rows.Select(row =>
        {
            var serial = row.Line?.SerialNumber?.Trim();
            if (!string.IsNullOrEmpty(serial) && existing.Contains(serial))
            {
                var errors = row.Errors.Concat([$"الرقم التسلسلي «{serial}» مسجّل بالفعل على وحدة أخرى في المخزون"]).ToList();
                return row with { Errors = errors, ItemsToCreate = 0, Line = null };
            }
            return row;
        })];
    }

    private static async Task EnsureSerialsAreFreeInDbAsync(RetailDbContext db, List<StockImportRow> rows, CancellationToken cancellationToken)
    {
        var serials = rows.Select(r => r.Line?.SerialNumber?.Trim()).Where(s => !string.IsNullOrEmpty(s)).Select(s => s!.ToLowerInvariant()).Distinct().ToList();
        if (serials.Count == 0) return;
        var conflict = await db.Units.AsNoTracking()
            .Where(u => u.SerialNumber != null && serials.Contains(u.SerialNumber.ToLower()))
            .Select(u => u.SerialNumber)
            .FirstOrDefaultAsync(cancellationToken);
        if (conflict is not null)
            throw new RetailException(409, $"Serial number '{conflict}' is already registered on another unit.");
    }

    private static Dictionary<string, string[]> RowErrors(IEnumerable<StockImportRow> rows) =>
        rows.Where(row => row.Errors.Count > 0).ToDictionary(row => $"الصف {row.Row}", row => row.Errors.ToArray());

    private static StockImportResult Summarize(List<StockImportRow> rows, bool imported, IReadOnlyList<StockImportedItem>? items) => new(
        [.. rows.Select(row => new StockImportRowView(row.Row, row.ModelName, row.Condition, row.Quantity, row.ItemsToCreate, row.Errors))],
        rows.Count(row => row.Errors.Count == 0), rows.Count(row => row.Errors.Count > 0),
        rows.Sum(row => row.ItemsToCreate), imported, items);
}
