using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Physical inventory stocktake (barcode / serial counting): open a session, scan units against currently available stock,
/// see live matched/missing/unexpected variance, close the session, and export the variance report.
/// </summary>
public sealed class StocktakeService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    public async Task<IReadOnlyList<StocktakeSummaryView>> ListAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var sessions = await db.StocktakeSessions.AsNoTracking()
            .OrderByDescending(s => s.CreatedAtUtc)
            .Take(100)
            .ToListAsync(cancellationToken);

        var openIds = sessions.Where(s => s.Status == StocktakeStatus.Open).Select(s => s.Id).ToList();
        if (openIds.Count == 0) return sessions.Select(MapSummary).ToList();

        var availableUnitIds = (await db.Units.AsNoTracking()
            .Where(u => u.Status == UnitStatus.Available)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken)).ToHashSet();
        var openScans = await db.StocktakeScans.AsNoTracking()
            .Where(s => openIds.Contains(s.SessionId))
            .Select(s => new { s.SessionId, s.UnitId, s.Outcome })
            .ToListAsync(cancellationToken);
        var scansBySession = openScans.GroupBy(s => s.SessionId).ToDictionary(g => g.Key, g => g.ToList());

        return sessions.Select(s =>
        {
            if (s.Status != StocktakeStatus.Open) return MapSummary(s);
            var sessionScans = scansBySession.GetValueOrDefault(s.Id);
            var matched = sessionScans?.Where(x => x.Outcome == StocktakeScanOutcome.Matched && x.UnitId is Guid uid && availableUnitIds.Contains(uid))
                .Select(x => x.UnitId!.Value).Distinct().Count() ?? 0;
            var extra = sessionScans?.Count(x => x.Outcome != StocktakeScanOutcome.Matched) ?? 0;
            return new StocktakeSummaryView(s.Id, s.Code, s.Title, s.Status, s.Notes,
                availableUnitIds.Count, matched, Math.Max(0, availableUnitIds.Count - matched), extra,
                s.CreatedAtUtc, s.CompletedAtUtc, s.RowVersion);
        }).ToList();
    }

    public async Task<StocktakeSummaryView> CreateAsync(StocktakeCreateRequest request, Guid actorId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74829101)", cancellationToken);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var today = BusinessDay.Of(now, businessZone);
            var prefix = $"STK-{today:yyyyMMdd}-";
            var existingCodes = await db.StocktakeSessions.AsNoTracking()
                .Where(s => s.Code.StartsWith(prefix))
                .Select(s => s.Code)
                .ToListAsync(cancellationToken);
            var nextSeq = existingCodes
                .Select(c => int.TryParse(c.AsSpan(prefix.Length), out var n) ? n : 0)
                .DefaultIfEmpty(0)
                .Max() + 1;
            var availableCount = await db.Units.AsNoTracking().CountAsync(u => u.Status == UnitStatus.Available, cancellationToken);

            var entity = new StocktakeSession
            {
                Id = Guid.CreateVersion7(),
                Code = $"{prefix}{nextSeq:D3}",
                Title = OrderRules.Optional(request.Title, 160, "Title"),
                Status = StocktakeStatus.Open,
                Notes = OrderRules.Optional(request.Notes, 500, "Notes"),
                ExpectedCount = availableCount,
                MatchedCount = 0,
                MissingCount = availableCount,
                ExtraCount = 0,
                CreatedByUserAccountId = actorId,
                CreatedAtUtc = now
            };
            db.StocktakeSessions.Add(entity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapSummary(entity);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<StocktakeDetailView> GetDetailAsync(Guid id, bool includeCosts, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var session = await db.StocktakeSessions.AsNoTracking().SingleOrDefaultAsync(s => s.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Stocktake session was not found.");
        var scans = await db.StocktakeScans.AsNoTracking()
            .Where(s => s.SessionId == id)
            .OrderByDescending(s => s.ScannedAtUtc)
            .ToListAsync(cancellationToken);

        if (session.Status != StocktakeStatus.Open)
        {
            var historicalMissing = session.MissingSnapshot
                .Select(m => new StocktakeMissingUnitView(m.UnitId, m.StockItemCode, m.Name, m.Condition, includeSerials ? m.SerialNumber : null, includeCosts ? m.AcquisitionCost : null))
                .ToList();
            return new StocktakeDetailView(MapSummary(session), scans.Select(s => MapScan(s, includeSerials)).ToList(), historicalMissing);
        }

        var matchedUnitIds = scans
            .Where(s => s.Outcome == StocktakeScanOutcome.Matched && s.UnitId.HasValue)
            .Select(s => s.UnitId!.Value)
            .ToHashSet();
        var availableUnits = await db.Units.AsNoTracking().Include(u => u.StockItem)
            .Where(u => u.Status == UnitStatus.Available)
            .OrderBy(u => u.StockItem.Code).ThenBy(u => u.SerialNumber)
            .ToListAsync(cancellationToken);

        var availableUnitIds = availableUnits.Select(u => u.Id).ToHashSet();
        var missing = availableUnits
            .Where(u => !matchedUnitIds.Contains(u.Id))
            .Select(u => new StocktakeMissingUnitView(u.Id, u.StockItem.Code, u.Name, u.Condition, includeSerials ? u.SerialNumber : null, includeCosts ? u.AcquisitionCost : null))
            .ToList();

        return new StocktakeDetailView(BuildLiveSummary(session, availableUnitIds, scans), scans.Select(s => MapScan(s, includeSerials)).ToList(), missing);
    }

    /// <summary>Scans one barcode (item code MA-..., serial number, or direct unit id) into an open stocktake session.</summary>
    public async Task<StocktakeScanResult> ScanAsync(Guid sessionId, StocktakeScanRequest request, Guid actorId, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        var raw = request.Code?.Trim();
        if (string.IsNullOrWhiteSpace(raw) && request.UnitId is null)
            throw new RetailException(400, "Enter or scan an item code or serial number.");
        if (raw is { Length: > 128 })
            throw new RetailException(400, "Scanned code must be at most 128 characters.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM stocktake_sessions WHERE id = {sessionId} FOR UPDATE", cancellationToken);
            var session = await db.StocktakeSessions.SingleOrDefaultAsync(s => s.Id == sessionId, cancellationToken)
                ?? throw new RetailException(404, "Stocktake session was not found.");
            if (session.Status != StocktakeStatus.Open)
                throw new RetailException(409, "Only an open stocktake session accepts scans.");

            var existingScans = await db.StocktakeScans.AsNoTracking()
                .Where(s => s.SessionId == sessionId)
                .ToListAsync(cancellationToken);
            var scannedUnitIds = existingScans.Where(s => s.UnitId.HasValue).Select(s => s.UnitId!.Value).ToHashSet();

            InventoryUnit? matchedUnit = null;
            string outcome = StocktakeScanOutcome.Unknown;
            string scannedCode = raw ?? "";

            if (request.UnitId is Guid directUnitId)
            {
                if (scannedUnitIds.Contains(directUnitId))
                    return await DuplicateResultAsync(db, session, existingScans, "This unit was already scanned in this session.", includeSerials, cancellationToken);

                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {directUnitId} FOR UPDATE", cancellationToken);
                matchedUnit = await db.Units.AsNoTracking().Include(u => u.StockItem)
                    .SingleOrDefaultAsync(u => u.Id == directUnitId, cancellationToken)
                    ?? throw new RetailException(404, "The inventory unit was not found.");
                scannedCode = matchedUnit.SerialNumber ?? matchedUnit.StockItem.Code;
                outcome = matchedUnit.Status == UnitStatus.Available ? StocktakeScanOutcome.Matched : StocktakeScanOutcome.Unexpected;
            }
            else if (!string.IsNullOrWhiteSpace(raw))
            {
                var rawLower = raw.ToLowerInvariant();
                // 1) Try exact case-insensitive serial number match first (never ILike wildcard!)
                var bySerial = await db.Units.AsNoTracking().Include(u => u.StockItem)
                    .Where(u => u.SerialNumber != null && u.SerialNumber.ToLower() == rawLower)
                    .OrderByDescending(u => u.Status == UnitStatus.Available)
                    .FirstOrDefaultAsync(cancellationToken);

                if (bySerial is not null)
                {
                    if (scannedUnitIds.Contains(bySerial.Id))
                        return await DuplicateResultAsync(db, session, existingScans,
                            includeSerials ? $"Serial {bySerial.SerialNumber} was already scanned." : "This unit was already scanned in this session.",
                            includeSerials, cancellationToken);

                    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {bySerial.Id} FOR UPDATE", cancellationToken);
                    matchedUnit = await db.Units.AsNoTracking().Include(u => u.StockItem)
                        .SingleAsync(u => u.Id == bySerial.Id, cancellationToken);
                    outcome = matchedUnit.Status == UnitStatus.Available ? StocktakeScanOutcome.Matched : StocktakeScanOutcome.Unexpected;
                }
                else
                {
                    // 2) Try exact stock item code match (pick next unscanned Available unit)
                    var stockItem = await db.StockItems.AsNoTracking()
                        .SingleOrDefaultAsync(i => i.Code.ToLower() == rawLower, cancellationToken);
                    if (stockItem is not null)
                    {
                        var itemUnits = await db.Units.AsNoTracking().Include(u => u.StockItem)
                            .Where(u => u.StockItemId == stockItem.Id && u.Status == UnitStatus.Available)
                            .OrderBy(u => u.CreatedAtUtc)
                            .ToListAsync(cancellationToken);
                        foreach (var candidate in itemUnits.Where(u => !scannedUnitIds.Contains(u.Id)))
                        {
                            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {candidate.Id} FOR UPDATE", cancellationToken);
                            var lockedCandidate = await db.Units.AsNoTracking().Include(u => u.StockItem)
                                .SingleAsync(u => u.Id == candidate.Id, cancellationToken);
                            if (lockedCandidate.Status == UnitStatus.Available)
                            {
                                matchedUnit = lockedCandidate;
                                outcome = StocktakeScanOutcome.Matched;
                                break;
                            }
                        }

                        if (matchedUnit is null)
                        {
                            // All available units of this stock item were already scanned — record as Unexpected overage
                            var overage = new StocktakeScan
                            {
                                Id = Guid.CreateVersion7(),
                                SessionId = sessionId,
                                UnitId = null,
                                StockItemId = stockItem.Id,
                                ScannedCode = raw,
                                ItemCode = stockItem.Code,
                                ItemName = stockItem.ModelName,
                                SerialNumber = null,
                                Condition = stockItem.Condition,
                                Outcome = StocktakeScanOutcome.Unexpected,
                                ScannedByUserAccountId = actorId,
                                ScannedAtUtc = timeProvider.GetUtcNow().ToUniversalTime()
                            };
                            db.StocktakeScans.Add(overage);
                            await db.SaveChangesAsync(cancellationToken);
                            await transaction.CommitAsync(cancellationToken);
                            existingScans.Add(overage);
                            return await BuildScanResultAsync(db, session, existingScans, overage, false, "Extra unit scanned beyond expected stock count.", includeSerials, cancellationToken);
                        }
                    }
                }
            }

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var scan = new StocktakeScan
            {
                Id = Guid.CreateVersion7(),
                SessionId = sessionId,
                UnitId = matchedUnit?.Id,
                StockItemId = matchedUnit?.StockItemId,
                ScannedCode = scannedCode,
                ItemCode = matchedUnit?.StockItem.Code,
                ItemName = matchedUnit?.Name,
                SerialNumber = matchedUnit?.SerialNumber,
                Condition = matchedUnit?.Condition,
                Outcome = outcome,
                ScannedByUserAccountId = actorId,
                ScannedAtUtc = now
            };
            db.StocktakeScans.Add(scan);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            existingScans.Add(scan);

            var msg = outcome switch
            {
                StocktakeScanOutcome.Matched => $"Matched: {scan.ItemName}",
                StocktakeScanOutcome.Unexpected => $"Unexpected status ({matchedUnit?.Status}): {scan.ItemName}",
                _ => $"Unknown code: {scannedCode}"
            };
            return await BuildScanResultAsync(db, session, existingScans, scan, false, msg, includeSerials, cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task RemoveScanAsync(Guid sessionId, Guid scanId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM stocktake_sessions WHERE id = {sessionId} FOR UPDATE", cancellationToken);
            var session = await db.StocktakeSessions.AsNoTracking().SingleOrDefaultAsync(s => s.Id == sessionId, cancellationToken)
                ?? throw new RetailException(404, "Stocktake session was not found.");
            if (session.Status != StocktakeStatus.Open)
                throw new RetailException(409, "Cannot edit scans on a closed stocktake session.");
            var scan = await db.StocktakeScans.SingleOrDefaultAsync(s => s.Id == scanId && s.SessionId == sessionId, cancellationToken)
                ?? throw new RetailException(404, "Scan was not found.");
            db.StocktakeScans.Remove(scan);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<StocktakeSummaryView> CompleteAsync(Guid id, StocktakeCompleteRequest request, Guid actorId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM stocktake_sessions WHERE id = {id} FOR UPDATE", cancellationToken);
            var session = await db.StocktakeSessions.SingleOrDefaultAsync(s => s.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Stocktake session was not found.");
            if (session.RowVersion != request.RowVersion) throw new RetailException(409, "This stocktake was changed by another user.");
            if (session.Status != StocktakeStatus.Open) throw new RetailException(409, "Only an open stocktake can be completed.");

            var scans = await db.StocktakeScans.AsNoTracking().Where(s => s.SessionId == id).ToListAsync(cancellationToken);
            var matchedUnitIds = scans
                .Where(s => s.Outcome == StocktakeScanOutcome.Matched && s.UnitId.HasValue)
                .Select(s => s.UnitId!.Value)
                .ToHashSet();
            var availableUnits = await db.Units.AsNoTracking().Include(u => u.StockItem)
                .Where(u => u.Status == UnitStatus.Available)
                .OrderBy(u => u.StockItem.Code).ThenBy(u => u.SerialNumber)
                .ToListAsync(cancellationToken);

            var availableUnitIds = availableUnits.Select(u => u.Id).ToHashSet();
            var missingSnapshot = availableUnits
                .Where(u => !matchedUnitIds.Contains(u.Id))
                .Select(u => new StocktakeMissingSnapshot(u.Id, u.StockItem.Code, u.Name, u.Condition, u.SerialNumber, u.AcquisitionCost))
                .ToList();

            var matched = availableUnitIds.Count(matchedUnitIds.Contains);
            var extra = scans.Count(s => s.Outcome != StocktakeScanOutcome.Matched);
            var now = timeProvider.GetUtcNow().ToUniversalTime();

            session.Status = StocktakeStatus.Completed;
            session.Notes = OrderRules.Optional(request.Notes, 500, "Notes") ?? session.Notes;
            session.ExpectedCount = availableUnits.Count;
            session.MatchedCount = matched;
            session.MissingCount = missingSnapshot.Count;
            session.ExtraCount = extra;
            session.MissingSnapshot = missingSnapshot;
            session.CompletedByUserAccountId = actorId;
            session.CompletedAtUtc = now;
            session.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapSummary(session);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<StocktakeSummaryView> CancelAsync(Guid id, long rowVersion, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM stocktake_sessions WHERE id = {id} FOR UPDATE", cancellationToken);
            var session = await db.StocktakeSessions.SingleOrDefaultAsync(s => s.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Stocktake session was not found.");
            if (session.RowVersion != rowVersion) throw new RetailException(409, "This stocktake was changed by another user.");
            if (session.Status != StocktakeStatus.Open) throw new RetailException(409, "Only an open stocktake can be cancelled.");
            session.Status = StocktakeStatus.Cancelled;
            session.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapSummary(session);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<(string Code, ExportTable Table)> ExportAsync(Guid id, bool includeCosts, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var session = await db.StocktakeSessions.AsNoTracking().SingleOrDefaultAsync(s => s.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Stocktake session was not found.");
        var scans = await db.StocktakeScans.AsNoTracking().Where(s => s.SessionId == id)
            .OrderByDescending(s => s.ScannedAtUtc).ThenBy(s => s.Id).Take(ExportRules.ReadLimit).ToListAsync(cancellationToken);
        ExportRules.EnsureWithinLimit(scans.Count);
        var remaining = ExportRules.ReadLimit - scans.Count;
        var matched = scans.Where(s => s.Outcome == StocktakeScanOutcome.Matched && s.UnitId.HasValue)
            .Select(s => s.UnitId!.Value).ToList();
        var missingUnits = session.Status == StocktakeStatus.Open
            ? await db.Units.AsNoTracking().Where(unit => unit.Status == UnitStatus.Available && !matched.Contains(unit.Id))
                .OrderBy(unit => unit.StockItem.Code).ThenBy(unit => unit.SerialNumber).ThenBy(unit => unit.Id)
                .Take(remaining)
                .Select(unit => new StocktakeMissingUnitView(unit.Id, unit.StockItem.Code, unit.Name, unit.Condition,
                    includeSerials ? unit.SerialNumber : null, includeCosts ? unit.AcquisitionCost : null))
                .ToListAsync(cancellationToken)
            : session.MissingSnapshot.Take(remaining).Select(unit => new StocktakeMissingUnitView(unit.UnitId, unit.StockItemCode,
                unit.Name, unit.Condition, includeSerials ? unit.SerialNumber : null, includeCosts ? unit.AcquisitionCost : null)).ToList();
        ExportRules.EnsureWithinLimit(scans.Count + missingUnits.Count);

        List<string> columns = ["result", "code", "model", "condition"];
        if (includeSerials) columns.Add("serial");
        columns.AddRange(["scanned code", "scanned at"]);
        if (includeCosts) columns.Add("cost");

        var rows = new List<IReadOnlyList<ExportCell>>();
        foreach (var entry in scans)
        {
            var scan = MapScan(entry, includeSerials);
            List<ExportCell> cells =
            [
                ExportCell.Text(scan.Outcome),
                ExportCell.Text(scan.ItemCode),
                ExportCell.Text(scan.ItemName),
                ExportCell.Text(scan.Condition)
            ];
            if (includeSerials) cells.Add(ExportCell.Text(scan.SerialNumber));
            cells.Add(ExportCell.Text(scan.ScannedCode));
            cells.Add(ExportCell.Instant(scan.ScannedAtUtc, businessZone));
            if (includeCosts) cells.Add(ExportCell.Number(null));
            rows.Add(cells);
        }
        foreach (var missing in missingUnits)
        {
            List<ExportCell> cells =
            [
                ExportCell.Text("Missing"),
                ExportCell.Text(missing.StockItemCode),
                ExportCell.Text(missing.Name),
                ExportCell.Text(missing.Condition)
            ];
            if (includeSerials) cells.Add(ExportCell.Text(missing.SerialNumber));
            cells.Add(ExportCell.Text(null));
            cells.Add(ExportCell.Text(null));
            if (includeCosts) cells.Add(ExportCell.Number(missing.AcquisitionCost));
            rows.Add(cells);
        }

        return (session.Code, new ExportTable(columns, rows));
    }

    private async Task<StocktakeScanResult> DuplicateResultAsync(RetailDbContext db, StocktakeSession session,
        IReadOnlyList<StocktakeScan> scans, string message, bool includeSerials, CancellationToken ct) =>
        await BuildScanResultAsync(db, session, scans, null, true, message, includeSerials, ct);

    private async Task<StocktakeScanResult> BuildScanResultAsync(RetailDbContext db, StocktakeSession session,
        IReadOnlyList<StocktakeScan> scans, StocktakeScan? scan, bool duplicate, string message, bool includeSerials, CancellationToken ct)
    {
        var availableUnitIds = (await db.Units.AsNoTracking()
            .Where(u => u.Status == UnitStatus.Available)
            .Select(u => u.Id)
            .ToListAsync(ct)).ToHashSet();
        var live = BuildLiveSummary(session, availableUnitIds, scans);
        return new StocktakeScanResult(scan is null ? null : MapScan(scan, includeSerials), duplicate, message,
            live.ExpectedCount, live.MatchedCount, live.MissingCount, live.ExtraCount);
    }

    private static StocktakeSummaryView BuildLiveSummary(StocktakeSession session, HashSet<Guid> availableUnitIds, IReadOnlyList<StocktakeScan> scans)
    {
        var matched = scans
            .Where(s => s.Outcome == StocktakeScanOutcome.Matched && s.UnitId is Guid uid && availableUnitIds.Contains(uid))
            .Select(s => s.UnitId!.Value)
            .Distinct()
            .Count();
        var extra = scans.Count(s => s.Outcome != StocktakeScanOutcome.Matched);
        return new StocktakeSummaryView(session.Id, session.Code, session.Title, session.Status, session.Notes,
            availableUnitIds.Count, matched, Math.Max(0, availableUnitIds.Count - matched), extra,
            session.CreatedAtUtc, session.CompletedAtUtc, session.RowVersion);
    }

    private static StocktakeSummaryView MapSummary(StocktakeSession s) => new(s.Id, s.Code, s.Title, s.Status, s.Notes,
        s.ExpectedCount, s.MatchedCount, s.MissingCount, s.ExtraCount, s.CreatedAtUtc, s.CompletedAtUtc, s.RowVersion);

    private static StocktakeScanView MapScan(StocktakeScan s, bool includeSerials)
    {
        var safeScannedCode = !includeSerials && !string.IsNullOrWhiteSpace(s.SerialNumber)
            ? (s.ItemCode ?? "•••")
            : s.ScannedCode;
        return new(s.Id, s.UnitId, safeScannedCode, s.ItemCode,
            s.ItemName, includeSerials ? s.SerialNumber : null, s.Condition, s.Outcome, s.ScannedAtUtc);
    }
}
