using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Inventory units: stock listing (cost/serial masking) and idempotent multi-batch goods receipt from a purchase order.
/// Receiving creates the stock items the store sells (a used piece is its own item, new pieces form a lot).
/// </summary>
public sealed class InventoryUnitService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private const int MaxReceiptLines = 200;

    public async Task<IReadOnlyList<UnitView>> ListUnitsAsync(string? status, Guid? productId, bool includeCosts = true, bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.Units.AsNoTracking().Include(unit => unit.StockItem).AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) { var value = status.Trim(); query = query.Where(unit => unit.Status == value); }
        if (productId is not null) query = query.Where(unit => unit.ProductId == productId);
        return (await query.OrderByDescending(unit => unit.ReceivedAtUtc).Take(500).ToListAsync(cancellationToken))
            .Select(unit => MapUnit(unit, includeCosts, includeSerials)).ToList();
    }

    /// <summary>Loads an already-committed receipt result (used for idempotent retries of a DEC-12 receipt batch).</summary>
    public async Task<ReceiptResult> GetReceiptResultAsync(Guid receiptId, bool includeCosts = true, bool includeSerials = true,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var itemIds = await db.Units.AsNoTracking()
            .Where(u => u.ReceiptId == receiptId)
            .Select(u => u.StockItemId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var items = itemIds.Count == 0
            ? []
            : await db.StockItems.AsNoTracking().Include(i => i.Units)
                .Where(i => itemIds.Contains(i.Id))
                .OrderBy(i => i.CreatedAtUtc).ThenBy(i => i.Id)
                .AsSplitQuery()
                .ToListAsync(cancellationToken);
        return new ReceiptResult(receiptId, items.Select(item => StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials)).ToList(), CreatedNow: false);
    }

    /// <summary>Loads the unredacted unit id, purchase line id, and acquisition cost for a committed receipt batch (used by FUT-07 commission accrual).</summary>
    public async Task<IReadOnlyList<ReceiptCommissionUnit>> GetReceiptCommissionUnitsAsync(Guid receiptId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Units.AsNoTracking()
            .Where(u => u.ReceiptId == receiptId)
            .OrderBy(u => u.CreatedAtUtc).ThenBy(u => u.Id)
            .Select(u => new ReceiptCommissionUnit(u.Id, u.PurchaseLineId, u.AcquisitionCost))
            .ToListAsync(cancellationToken);
    }

    public async Task<ReceiptResult> ReceiveAsync(ReceiveRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        if (request.Lines.Count is < 1 or > MaxReceiptLines)
            throw new RetailException(400, $"A receipt needs between 1 and {MaxReceiptLines} lines.");
        var batchNumber = request.BatchNumber < 1 ? 1 : request.BatchNumber;
        var idempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey) ? null : request.IdempotencyKey.Trim();
        if (idempotencyKey is not null && idempotencyKey.Length > 128)
            throw new RetailException(400, "Idempotency key is too long (at most 128 characters).");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (idempotencyKey is not null)
            {
                var existingByKey = await db.Receipts.AsNoTracking()
                    .SingleOrDefaultAsync(r => r.PurchaseId == request.PurchaseId && r.IdempotencyKey == idempotencyKey, cancellationToken);
                if (existingByKey is not null)
                {
                    await transaction.CommitAsync(cancellationToken);
                    return await GetReceiptResultAsync(existingByKey.Id, includeCosts, includeSerials, cancellationToken);
                }
            }
            else if (request.ReceiptId is null && batchNumber == 1)
            {
                var existing = await db.Receipts.AsNoTracking()
                    .AnyAsync(receipt => receipt.PurchaseId == request.PurchaseId, cancellationToken);
                if (existing)
                    throw new RetailException(409, "This purchase has already been received.");
            }

            var receipt = new PurchaseReceipt
            {
                Id = request.ReceiptId ?? Guid.CreateVersion7(),
                PurchaseId = request.PurchaseId,
                BatchNumber = batchNumber,
                IdempotencyKey = idempotencyKey,
                ReceivedByUserAccountId = actorId,
                ReceivedAtUtc = now,
                Notes = request.Notes?.Trim()
            };
            db.Receipts.Add(receipt);

            var seenSerials = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var line in request.Lines)
            {
                foreach (var sn in ExtractSerials(line))
                {
                    if (sn.Length > StockItemRules.MaxSerialLength)
                        throw new RetailException(400, $"Serial number is too long (at most {StockItemRules.MaxSerialLength} characters).");
                    if (!seenSerials.Add(sn))
                        throw new RetailException(400, $"Duplicate serial number '{sn}' in receipt.");
                }
            }
            if (seenSerials.Count > 0)
            {
                var lowerSerials = seenSerials.Select(sn => sn.ToLowerInvariant()).ToList();
                var conflict = await db.Units.AsNoTracking()
                    .Where(u => u.SerialNumber != null && lowerSerials.Contains(u.SerialNumber.ToLower()))
                    .Select(u => u.SerialNumber)
                    .FirstOrDefaultAsync(cancellationToken);
                if (conflict is not null)
                    throw new RetailException(409, $"Serial number '{conflict}' is already registered on another unit.");
            }

            var items = new List<StockItem>();
            var newLots = new Dictionary<string, StockItem>(StringComparer.Ordinal);
            foreach (var line in request.Lines)
            {
                var lotKey = StockItemRules.NewLotSignature(line);
                if (lotKey is not null && newLots.TryGetValue(lotKey, out var existingLot))
                {
                    await StockItemFactory.AppendUnitsToNewLotAsync(db, existingLot, line, request.Source, receipt.Id, now, cancellationToken);
                    continue;
                }
                var created = await StockItemFactory.CreateAsync(db, line, request.Source, receipt.Id, now, cancellationToken);
                if (lotKey is not null && created.Count == 1) newLots[lotKey] = created[0];
                items.AddRange(created);
            }
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex) when (ex.IsUniqueViolation())
            {
                throw new RetailException(409, "This purchase has already been received.");
            }
            await transaction.CommitAsync(cancellationToken);
            return new ReceiptResult(receipt.Id, items.Select(item => StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials)).ToList(), CreatedNow: true);
        }
        catch
        {
            await transaction.RollbackQuietlyAsync();
            throw;
        }
    }

    public async Task<bool> HasReceiptForPurchaseAsync(Guid purchaseId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Receipts.AsNoTracking().AnyAsync(r => r.PurchaseId == purchaseId, cancellationToken);
    }

    /// <summary>Compensating rollback for a freshly-created receipt when a cross-module purchase receipt fails downstream.</summary>
    public async Task RollbackUnreceivedReceiptAsync(Guid receiptId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var receipt = await db.Receipts.SingleOrDefaultAsync(r => r.Id == receiptId, cancellationToken);
            if (receipt is null) return;
            var units = await db.Units.Where(u => u.ReceiptId == receiptId).ToListAsync(cancellationToken);
            if (units.Any(u => u.Status != UnitStatus.Available || u.AssemblyId != null))
                throw new RetailException(409, "Cannot roll back a receipt whose units are already in use.");
            var itemIds = units.Select(u => u.StockItemId).Distinct().ToList();
            db.Units.RemoveRange(units);
            await db.SaveChangesAsync(cancellationToken);
            if (itemIds.Count > 0)
            {
                var emptyItems = await db.StockItems
                    .Where(item => itemIds.Contains(item.Id) && !db.Units.Any(u => u.StockItemId == item.Id))
                    .ToListAsync(cancellationToken);
                db.StockItems.RemoveRange(emptyItems);
            }
            db.Receipts.Remove(receipt);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static IEnumerable<string> ExtractSerials(ReceiptLine line)
    {
        if (line.SerialNumbers is { Count: > 0 } list)
        {
            foreach (var item in list)
            {
                var clean = item?.Trim();
                if (!string.IsNullOrEmpty(clean)) yield return clean;
            }
            yield break;
        }
        var single = line.SerialNumber?.Trim();
        if (!string.IsNullOrEmpty(single)) yield return single;
    }

    internal static UnitView MapUnit(InventoryUnit unit, bool includeCosts, bool includeSerials) => new(unit.Id, unit.StockItemId,
        unit.StockItem.Code, unit.ProductId, unit.Name, unit.Condition, unit.InspectionCondition,
        includeSerials ? unit.SerialNumber : null, includeCosts ? unit.SourceName : null, includeCosts ? unit.SourceType : null,
        includeCosts ? unit.PurchaseKind : null, includeCosts ? unit.PurchaseDate : null,
        includeCosts ? unit.AcquisitionCost : null, includeCosts ? unit.PartnerPercentOverride : null, includeCosts ? unit.PartnerId : null,
        unit.Status, unit.AssemblyId, unit.ReceivedAtUtc, unit.RowVersion, unit.ExcludedFromStockValue);
}
