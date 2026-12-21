using System.Security.Cryptography;
using System.Text;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace HardwareStore.Modules.Purchasing;

/// <summary>Snapshot of a purchase line used to validate FUT-07 direct commission agreements across modules.</summary>
public sealed record PurchaseLineCommissionInfo(Guid PurchaseId, string PurchaseCode, string PurchaseStatus, long PurchaseRowVersion,
    Guid LineId, string ModelName, string Condition, int Quantity, int ReceivedQuantity, int CancelledQuantity, int RemainingQuantity);

/// <summary>Batch-loaded human-readable references for purchases and purchase lines.</summary>
public sealed record PurchaseCommissionReferences(
    IReadOnlyDictionary<Guid, string> PurchaseCodes,
    IReadOnlyDictionary<Guid, (string ModelName, string Condition)> Lines);

/// <summary>Stored summary of a payment matched by idempotency key for payload verification.</summary>
public sealed record PurchasePaymentIdempotencySnapshot(decimal Amount, string Method, Guid? MoneyAccountId);

/// <summary>Information recorded for one payment movement against a purchase.</summary>
public sealed record PurchasePaymentRecord(Guid Id, string Method, Guid? MoneyAccountId, decimal Amount, DateOnly OccurredOn,
    DateTimeOffset PaidAtUtc, Guid ActorUserAccountId, bool IsAdvance = false, string? IdempotencyKey = null,
    string? Reference = null, string? Note = null);

/// <summary>One line inside a reserved DEC-12 receipt batch ready to materialize inventory units in Retail.</summary>
public sealed record ReservedReceiptBatchLine(PurchaseLineView PurchaseLine, int Quantity, IReadOnlyList<string> SerialNumbers);

/// <summary>Result of reserving a multi-batch goods receipt atomically under row lock in Purchasing.</summary>
public sealed record ReservedReceiptBatch(
    PurchaseView Purchase,
    PurchaseReceiptBatchView Batch,
    IReadOnlyList<ReservedReceiptBatchLine> Lines,
    bool AlreadyExists,
    bool IsFirstBatch);

/// <summary>
/// Purchases from sellers. A purchase is edited as a draft, then received in one or more DEC-12 batches
/// (or cancelled while still a draft; remaining unreceived quantities on a partially received purchase can be cancelled).
/// </summary>
public sealed class PurchaseService(IDbContextFactory<PurchasingDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    private static readonly IReadOnlyList<string> EmptyRedacted = [];
    private static readonly IReadOnlyList<string> PurchaseListCostRedacted = ["total", "remaining", "receivedTotal"];
    private static readonly IReadOnlyList<string> PurchaseViewCostRedacted =
        ["total", "receivedTotal", "cancelledTotal", "returnDeductedAmount", "creditAppliedAmount", "paidAmount", "tradeInValue", "remaining"];
    private static readonly IReadOnlyList<string> PaymentAmountRedacted = ["amount"];
    private static readonly IReadOnlyList<string> BatchCostRedacted = ["batchTotal"];

    public async Task<PagedResult<PurchaseListItem>> ListAsync(PurchaseQuery query, CancellationToken cancellationToken = default,
        bool includeCosts = true)
    {
        if (query.OwedOnly && !includeCosts)
            throw CostPermissionRequired("purchasing.filter_owed");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchases = db.Purchases.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            var status = ParseStatusFilter(query.Status);
            purchases = purchases.Where(purchase => purchase.Status == status);
        }
        if (!string.IsNullOrWhiteSpace(query.Search)) purchases = Matching(purchases, query.Search);
        if (query.OwedOnly)
            purchases = purchases.Where(purchase => (purchase.Status == PurchaseStatus.Received || purchase.Status == PurchaseStatus.PartiallyReceived) && purchase.Remaining > 0);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);
        var total = await purchases.CountAsync(cancellationToken);
        var raw = await purchases.OrderByDescending(purchase => purchase.CreatedAtUtc).ThenByDescending(purchase => purchase.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(purchase => new
            {
                purchase.Id,
                purchase.Code,
                SellerId = purchase.Seller.Id,
                SellerKind = purchase.Seller.Kind,
                SellerName = purchase.Seller.Name,
                SellerPhone = purchase.Seller.Phone,
                purchase.Kind,
                purchase.Status,
                purchase.PurchaseDate,
                purchase.Total,
                purchase.ReceivedTotal,
                purchase.Remaining,
                LineCount = purchase.Lines.Count,
                purchase.CreatedAtUtc,
                purchase.IsBillPosted
            })
            .ToListAsync(cancellationToken);
        var rows = raw.Select(purchase => new PurchaseListItem(
            purchase.Id, purchase.Code,
            new SellerSummary(purchase.SellerId, purchase.SellerKind, purchase.SellerName, purchase.SellerPhone),
            purchase.Kind, purchase.Status, purchase.PurchaseDate,
            includeCosts ? purchase.Total : null,
            includeCosts ? purchase.Remaining : null,
            purchase.LineCount, purchase.CreatedAtUtc, purchase.IsBillPosted,
            includeCosts ? EmptyRedacted : PurchaseListCostRedacted,
            includeCosts ? purchase.ReceivedTotal : null)).ToList();
        return new PagedResult<PurchaseListItem>(rows, page, pageSize, total);
    }

    public async Task<PurchaseOwedSummary> OwedSummaryAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var owed = db.Purchases.AsNoTracking()
            .Where(purchase => (purchase.Status == PurchaseStatus.Received || purchase.Status == PurchaseStatus.PartiallyReceived) && purchase.Remaining > 0);
        return new PurchaseOwedSummary(await owed.CountAsync(cancellationToken), await owed.SumAsync(purchase => (decimal?)purchase.Remaining, cancellationToken) ?? 0m);
    }

    /// <summary>
    /// Purchases dated in the range as an export table. The seller's national ID is never exported;
    /// monetary columns are included only when <paramref name="includeCosts"/> is true.
    /// Reads at most <see cref="ExportRules.ReadLimit"/> rows.
    /// </summary>
    public async Task<ExportTable> ExportAsync(DateOnly from, DateOnly to, bool includeCosts = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Purchases.AsNoTracking()
            .Where(purchase => purchase.PurchaseDate >= from && purchase.PurchaseDate <= to)
            .OrderBy(purchase => purchase.PurchaseDate).ThenBy(purchase => purchase.CreatedAtUtc).Take(ExportRules.ReadLimit)
            .Select(purchase => new
            {
                purchase.Code, purchase.PurchaseDate, SellerName = purchase.Seller.Name, SellerPhone = purchase.Seller.Phone,
                purchase.Kind, purchase.Status, purchase.PaymentMethod, purchase.Total, purchase.PaidAmount, purchase.TradeInValue,
                purchase.Remaining, Lines = purchase.Lines.Count, purchase.ReceivedAtUtc
            })
            .ToListAsync(cancellationToken);
        List<string> columns = ["code", "date", "seller", "seller phone", "kind", "status", "payment method"];
        if (includeCosts) columns.AddRange(["total", "paid", "trade-in", "remaining"]);
        columns.AddRange(["lines", "received"]);
        return new ExportTable(
            columns,
            [.. rows.Select(row =>
            {
                List<ExportCell> cells =
                [
                    ExportCell.Text(row.Code), ExportCell.Date(row.PurchaseDate), ExportCell.Text(row.SellerName), ExportCell.Text(row.SellerPhone),
                    ExportCell.Text(row.Kind), ExportCell.Text(row.Status), ExportCell.Text(row.PaymentMethod)
                ];
                if (includeCosts)
                    cells.AddRange([ExportCell.Number(row.Total), ExportCell.Number(row.PaidAmount), ExportCell.Number(row.TradeInValue), ExportCell.Number(row.Remaining)]);
                cells.AddRange([ExportCell.Number(row.Lines), ExportCell.Instant(row.ReceivedAtUtc, businessZone)]);
                return (IReadOnlyList<ExportCell>)cells;
            })]);
    }

    public async Task<PurchaseView> GetAsync(Guid id, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return ToView(await LoadAsync(db, id, track: false, cancellationToken), includeCosts, includeSerials);
    }

    /// <summary>The purchase to receive (Draft or PartiallyReceived); Received or Cancelled is a 409.</summary>
    public Task<PurchaseView> GetDraftAsync(Guid id, CancellationToken cancellationToken = default) =>
        GetDraftAsync(id, expectedRowVersion: null, cancellationToken);

    public async Task<PurchaseView> GetDraftAsync(Guid id, long? expectedRowVersion, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, id, track: false, cancellationToken);
        if (!PurchaseStatus.IsOpenForReceiving(purchase.Status))
            throw new PurchasingException(409, $"Purchase {purchase.Code} is {purchase.Status} and can no longer be changed.");
        if (expectedRowVersion is long version) EnsureVersion(purchase, version);
        return ToView(purchase, includeCosts: true, includeSerials: true);
    }

    public async Task<PurchaseView> CreateAsync(PurchaseRequest request, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var checkedPurchase = PurchaseDraftRules.Check(request, BusinessDay.Of(now, businessZone));
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var seller = await FindSellerAsync(db, request.SellerId, cancellationToken);
        var purchase = new Purchase
        {
            Id = Guid.CreateVersion7(),
            Code = await db.NextPurchaseCodeAsync(cancellationToken),
            Kind = checkedPurchase.Kind,
            PaymentMethod = checkedPurchase.Payment.Method,
            CreatedByUserAccountId = actorId,
            CreatedAtUtc = now,
            Seller = seller
        };
        purchase.Revise(seller.Id, checkedPurchase, now);
        db.Purchases.Add(purchase);
        await db.SaveChangesAsync(cancellationToken);
        return ToView(purchase, includeCosts, includeSerials);
    }

    /// <summary>
    /// Acquires a PostgreSQL session advisory lock for cross-module coordination on one purchase
    /// (serializing draft edits, cancellations, goods receipts, and commission agreement mutations).
    /// </summary>
    public Task<IAsyncDisposable> AcquireCoordinationLockAsync(Guid purchaseId, CancellationToken cancellationToken = default) =>
        AcquireAdvisoryLockAsync("mas:purchase", purchaseId, cancellationToken);

    /// <summary>Acquires a PostgreSQL session advisory lock for cross-module coordination on one seller (e.g. DEC-15 linking).</summary>
    public Task<IAsyncDisposable> AcquireSellerCoordinationLockAsync(Guid sellerId, CancellationToken cancellationToken = default) =>
        AcquireAdvisoryLockAsync("mas:seller", sellerId, cancellationToken);

    private async Task<IAsyncDisposable> AcquireAdvisoryLockAsync(string scope, Guid id, CancellationToken cancellationToken)
    {
        var key = ComputeAdvisoryKey(scope, id);
        var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        try
        {
            await db.Database.OpenConnectionAsync(cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_lock({key})", cancellationToken);
            return new AdvisoryLockHandle(db, key);
        }
        catch
        {
            await db.DisposeAsync();
            throw;
        }
    }

    private static long ComputeAdvisoryKey(string scope, Guid id)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"{scope}:{id:N}"));
        return BitConverter.ToInt64(hash, 0);
    }

    private sealed class AdvisoryLockHandle(PurchasingDbContext db, long key) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            try
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_unlock({key})", CancellationToken.None);
            }
            catch
            {
                // Closing the pinned connection below also releases session advisory locks in PostgreSQL.
            }
            finally
            {
                await db.DisposeAsync();
            }
        }
    }

    /// <summary>Loads a purchase line and parent purchase state for cross-module commission validation.</summary>
    public async Task<PurchaseLineCommissionInfo?> GetLineForCommissionAsync(Guid purchaseLineId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await (from l in db.PurchaseLines.AsNoTracking()
                      join p in db.Purchases.AsNoTracking() on l.PurchaseId equals p.Id
                      where l.Id == purchaseLineId
                      select new PurchaseLineCommissionInfo(
                          p.Id, p.Code, p.Status, p.RowVersion,
                          l.Id, l.ModelName, l.Condition, l.Quantity, l.ReceivedQuantity, l.CancelledQuantity,
                          l.Quantity - l.ReceivedQuantity - l.CancelledQuantity))
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>Batch-loads human-readable PO codes and line model names for commission agreements and statements (zero N+1).</summary>
    public async Task<PurchaseCommissionReferences> GetCommissionReferencesAsync(IReadOnlyCollection<Guid> purchaseIds,
        IReadOnlyCollection<Guid> lineIds, CancellationToken cancellationToken = default)
    {
        if (purchaseIds.Count == 0 && lineIds.Count == 0)
            return new PurchaseCommissionReferences(new Dictionary<Guid, string>(), new Dictionary<Guid, (string, string)>());
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var distinctPurchases = purchaseIds.Distinct().ToList();
        var distinctLines = lineIds.Distinct().ToList();
        var codes = distinctPurchases.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Purchases.AsNoTracking()
                .Where(p => distinctPurchases.Contains(p.Id))
                .Select(p => new { p.Id, p.Code })
                .ToDictionaryAsync(p => p.Id, p => p.Code, cancellationToken);
        var lines = distinctLines.Count == 0
            ? new Dictionary<Guid, (string ModelName, string Condition)>()
            : await db.PurchaseLines.AsNoTracking()
                .Where(l => distinctLines.Contains(l.Id))
                .Select(l => new { l.Id, l.ModelName, l.Condition })
                .ToDictionaryAsync(l => l.Id, l => (l.ModelName, l.Condition), cancellationToken);
        return new PurchaseCommissionReferences(codes, lines);
    }

    /// <summary>Returns purchase ids owned by a supplier (used for supplier-scoped returnable unit search).</summary>
    public async Task<IReadOnlyList<Guid>> ListPurchaseIdsForSellerAsync(Guid sellerId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Purchases.AsNoTracking()
            .Where(p => p.SellerId == sellerId)
            .Select(p => p.Id)
            .ToListAsync(cancellationToken);
    }

    public async Task<PurchaseView> UpdateAsync(Guid id, PurchaseRequest request, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true, IReadOnlySet<Guid>? lockedLineIds = null)
    {
        var rowVersion = request.RowVersion ?? throw new PurchasingException(400, "The purchase version is required.");
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var checkedPurchase = PurchaseDraftRules.Check(request, BusinessDay.Of(now, businessZone));
        var requestedLines = request.Lines ?? [];

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {id} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, id, track: true, cancellationToken);
            purchase.EnsureDraft();
            EnsureVersion(purchase, rowVersion);

            var existingById = purchase.Lines.ToDictionary(l => l.Id);
            var incomingByExistingId = new Dictionary<Guid, PurchaseLine>();
            for (var i = 0; i < requestedLines.Count; i++)
            {
                if (requestedLines[i].Id is Guid requestedLineId)
                {
                    if (!existingById.ContainsKey(requestedLineId))
                        throw new PurchasingException(400, "The selected line does not belong to this purchase.");
                    incomingByExistingId[requestedLineId] = checkedPurchase.Lines[i];
                }
            }

            if (lockedLineIds is { Count: > 0 })
            {
                foreach (var lockedId in lockedLineIds)
                {
                    if (!existingById.TryGetValue(lockedId, out var existingLine)) continue;
                    if (!incomingByExistingId.TryGetValue(lockedId, out var updatedLine))
                    {
                        throw new PurchasingException(409,
                            "Cannot remove or replace a purchase line that has active commission agreements. Cancel the agreements first or keep the line unchanged.",
                            new Dictionary<string, object?> { ["code"] = "PURCHASE_LINE_LOCKED_BY_COMMISSION", ["purchaseLineId"] = lockedId });
                    }
                    if (!string.Equals(existingLine.ModelName, updatedLine.ModelName, StringComparison.Ordinal)
                        || !string.Equals(existingLine.Condition, updatedLine.Condition, StringComparison.Ordinal)
                        || existingLine.CategoryId != updatedLine.CategoryId
                        || existingLine.ProductId != updatedLine.ProductId
                        || existingLine.UnitCost != updatedLine.UnitCost
                        || existingLine.Quantity != updatedLine.Quantity)
                    {
                        throw new PurchasingException(409,
                            "Cannot modify the item, quantity, or cost of a purchase line that has active commission agreements. Cancel the agreements first.",
                            new Dictionary<string, object?> { ["code"] = "PURCHASE_LINE_LOCKED_BY_COMMISSION", ["purchaseLineId"] = lockedId });
                    }
                }
            }

            purchase.Seller = await FindSellerAsync(db, request.SellerId, cancellationToken);
            purchase.ApplyHeader(purchase.Seller.Id, checkedPurchase, now);

            var toRemove = purchase.Lines.Where(l => !incomingByExistingId.ContainsKey(l.Id)).ToList();
            if (toRemove.Count > 0)
            {
                db.PurchaseLines.RemoveRange(toRemove);
                foreach (var removed in toRemove) purchase.Lines.Remove(removed);
            }

            for (var i = 0; i < requestedLines.Count; i++)
            {
                var checkedLine = checkedPurchase.Lines[i];
                if (requestedLines[i].Id is Guid preservedId && existingById.TryGetValue(preservedId, out var target))
                {
                    target.SortOrder = checkedLine.SortOrder;
                    target.CategoryId = checkedLine.CategoryId;
                    target.ProductId = checkedLine.ProductId;
                    target.ModelName = checkedLine.ModelName;
                    target.Condition = checkedLine.Condition;
                    target.Quantity = checkedLine.Quantity;
                    target.UnitCost = checkedLine.UnitCost;
                    target.LineTotal = checkedLine.LineTotal;
                    target.Price = checkedLine.Price;
                    target.WithBoardExtra = checkedLine.WithBoardExtra;
                    target.AloneExtra = checkedLine.AloneExtra;
                    target.SerialNumber = checkedLine.SerialNumber;
                    target.PartnerPercent = checkedLine.PartnerPercent;
                    target.PartnerId = checkedLine.PartnerId;
                    target.IsHidden = checkedLine.IsHidden;
                    target.WarrantyLabel = checkedLine.WarrantyLabel;
                    target.HasBox = checkedLine.HasBox;
                    target.InternalNote = checkedLine.InternalNote;
                    target.Specs = checkedLine.Specs;
                    target.BrandId = checkedLine.BrandId;
                    target.CopyPhotosFromItemId = checkedLine.CopyPhotosFromItemId;
                }
                else
                {
                    checkedLine.PurchaseId = purchase.Id;
                    purchase.Lines.Add(checkedLine);
                    db.PurchaseLines.Add(checkedLine);
                }
            }

            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToView(purchase, includeCosts, includeSerials);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    public async Task<PurchaseView> CancelAsync(Guid id, long rowVersion, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, id, track: true, cancellationToken);
        purchase.EnsureDraft();
        EnsureVersion(purchase, rowVersion);
        purchase.Status = PurchaseStatus.Cancelled;
        purchase.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        purchase.RowVersion++;
        await SaveChangesCheckedAsync(db, cancellationToken);
        return ToView(purchase, includeCosts, includeSerials);
    }

    /// <summary>Cancels remaining unreceived quantities on a partially received purchase while keeping earlier received batches intact.</summary>
    public async Task<PurchaseView> CancelRemainingAsync(Guid id, long rowVersion, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {id} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, id, track: true, cancellationToken);
            EnsureVersion(purchase, rowVersion);
            purchase.CancelRemaining(actorId, timeProvider.GetUtcNow().ToUniversalTime());
            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToView(purchase, includeCosts, includeSerials);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>
    /// Atomically reserves a DEC-12 goods-receiving batch under a row lock on <c>purchases</c>.
    /// Concurrent partial receives serialize on the row lock so total received never exceeds ordered quantities.
    /// Re-sending the same <c>IdempotencyKey</c> returns the existing batch without adding stock or money.
    /// </summary>
    public async Task<ReservedReceiptBatch> ReserveReceiptBatchAsync(Guid purchaseId, PurchaseReceiveRequest? request, Guid actorId,
        CancellationToken cancellationToken = default)
    {
        var idempotencyKey = TextRules.Optional(request?.IdempotencyKey, 128, "Idempotency key");
        var notes = TextRules.Optional(request?.Notes, 1000, "Notes");
        var now = timeProvider.GetUtcNow().ToUniversalTime();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {purchaseId} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, purchaseId, track: true, cancellationToken);

            if (idempotencyKey is not null)
            {
                var existingBatch = purchase.ReceiptBatches.FirstOrDefault(b => string.Equals(b.IdempotencyKey, idempotencyKey, StringComparison.Ordinal));
                if (existingBatch is not null)
                {
                    EnsureBatchIdempotencyMatch(purchase, existingBatch, request);
                    await transaction.CommitAsync(cancellationToken);
                    var existingView = ToView(purchase, includeCosts: true, includeSerials: true);
                    var batchView = existingView.ReceiptBatches!.Single(b => b.Id == existingBatch.Id);
                    return new ReservedReceiptBatch(existingView, batchView, [], AlreadyExists: true, IsFirstBatch: false);
                }
            }

            if (!PurchaseStatus.IsOpenForReceiving(purchase.Status))
                throw new PurchasingException(409, "This purchase is no longer open for receiving.");
            if (request?.RowVersion is long version)
                EnsureVersion(purchase, version);

            var lineById = purchase.Lines.ToDictionary(l => l.Id);
            var selections = new List<(PurchaseLine Line, int Quantity, List<string> Serials)>();
            if (request?.Lines is { Count: > 0 } requestedLines)
            {
                var seenLineIds = new HashSet<Guid>();
                foreach (var reqLine in requestedLines)
                {
                    if (!seenLineIds.Add(reqLine.PurchaseLineId))
                        throw new PurchasingException(400, "Duplicate purchase line in receipt request.");
                    if (!lineById.TryGetValue(reqLine.PurchaseLineId, out var line))
                        throw new PurchasingException(400, "The selected line does not belong to this purchase.");
                    if (reqLine.Quantity <= 0)
                        throw new PurchasingException(400, "Received quantity must be greater than zero.");
                    if (reqLine.Quantity > line.RemainingQuantity)
                        throw new PurchasingException(409, "Received quantity exceeds the remaining quantity on this line.");
                    var serials = NormalizeBatchSerials(reqLine.SerialNumbers, reqLine.Quantity, line);
                    selections.Add((line, reqLine.Quantity, serials));
                }
            }
            else
            {
                foreach (var line in purchase.Lines.OrderBy(l => l.SortOrder))
                {
                    if (line.RemainingQuantity <= 0) continue;
                    var serials = NormalizeBatchSerials(null, line.RemainingQuantity, line);
                    selections.Add((line, line.RemainingQuantity, serials));
                }
                if (selections.Count == 0)
                    throw new PurchasingException(409, "This purchase has no remaining quantities to receive.");
            }

            // Held guardrail (DEC-12): Full PC kept as a build stays single-batch complete receipt (no invented partial build split).
            if (purchase.KeepAsBuild)
            {
                var receivesAll = selections.Count == purchase.Lines.Count
                    && selections.All(s => s.Line.ReceivedQuantity == 0 && s.Quantity == s.Line.Quantity);
                if (!receivesAll)
                    throw new PurchasingException(400, "A full PC kept as a build must be received completely in one batch.");
            }

            var isFirstBatch = purchase.ReceiptBatches.Count == 0;
            var batchNumber = purchase.ReceiptBatches.Count == 0 ? 1 : purchase.ReceiptBatches.Max(b => b.BatchNumber) + 1;
            var batch = new PurchaseReceiptBatch
            {
                Id = Guid.CreateVersion7(),
                PurchaseId = purchase.Id,
                BatchNumber = batchNumber,
                IdempotencyKey = idempotencyKey,
                ReceivedByUserAccountId = actorId,
                ReceivedAtUtc = now,
                TotalQuantity = selections.Sum(s => s.Quantity),
                BatchTotal = decimal.Round(selections.Sum(s => s.Quantity * s.Line.UnitCost), 2),
                Notes = notes
            };
            foreach (var (line, qty, serials) in selections)
            {
                line.ReceivedQuantity += qty;
                batch.Lines.Add(new PurchaseReceiptBatchLine
                {
                    Id = Guid.CreateVersion7(),
                    BatchId = batch.Id,
                    PurchaseLineId = line.Id,
                    Quantity = qty,
                    UnitCost = line.UnitCost,
                    LineTotal = decimal.Round(qty * line.UnitCost, 2),
                    SerialNumbers = serials
                });
            }

            db.ReceiptBatches.Add(batch);
            purchase.ReceivedAtUtc ??= now;
            var allComplete = purchase.Lines.All(l => l.RemainingQuantity == 0);
            purchase.Status = allComplete ? PurchaseStatus.Received : PurchaseStatus.PartiallyReceived;
            purchase.RecalculateReceivedFinancials();
            purchase.UpdatedAtUtc = now;
            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            var view = ToView(purchase, includeCosts: true, includeSerials: true);
            var viewLineById = view.Lines.ToDictionary(l => l.Id);
            var reservedLines = selections.Select(s => new ReservedReceiptBatchLine(viewLineById[s.Line.Id], s.Quantity, s.Serials)).ToList();
            var reservedBatchView = view.ReceiptBatches!.Single(b => b.Id == batch.Id);
            return new ReservedReceiptBatch(view, reservedBatchView, reservedLines, AlreadyExists: false, IsFirstBatch: isFirstBatch);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Records the created build assembly id on a full-PC build purchase.</summary>
    public async Task<PurchaseView> SetAssemblyIdAsync(Guid purchaseId, Guid assemblyId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, purchaseId, track: true, cancellationToken);
        purchase.AssemblyId = assemblyId;
        purchase.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        purchase.RowVersion++;
        await SaveChangesCheckedAsync(db, cancellationToken);
        return ToView(purchase, includeCosts: true, includeSerials: true);
    }

    /// <summary>Compensating rollback for a single failed receipt batch, preserving all earlier committed batches.</summary>
    public async Task<bool> RollbackReceiptBatchAsync(Guid purchaseId, Guid batchId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {purchaseId} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, purchaseId, track: true, cancellationToken);
            var batch = purchase.ReceiptBatches.SingleOrDefault(b => b.Id == batchId);
            if (batch is null)
            {
                await transaction.CommitAsync(cancellationToken);
                return false;
            }
            var lineById = purchase.Lines.ToDictionary(l => l.Id);
            foreach (var bLine in batch.Lines)
            {
                if (lineById.TryGetValue(bLine.PurchaseLineId, out var pLine))
                    pLine.ReceivedQuantity = Math.Max(0, pLine.ReceivedQuantity - bLine.Quantity);
            }
            db.ReceiptBatchLines.RemoveRange(batch.Lines);
            db.ReceiptBatches.Remove(batch);
            purchase.ReceiptBatches.Remove(batch);

            if (purchase.ReceiptBatches.Count == 0)
            {
                purchase.Status = PurchaseStatus.Draft;
                purchase.ReceivedAtUtc = null;
                purchase.AssemblyId = null;
                var advances = purchase.Payments.Where(p => p.IsAdvance).ToList();
                if (advances.Count > 0)
                {
                    db.PurchasePayments.RemoveRange(advances);
                    foreach (var adv in advances) purchase.Payments.Remove(adv);
                }
            }
            else
            {
                purchase.Status = purchase.Lines.All(l => l.RemainingQuantity == 0)
                    ? PurchaseStatus.Received
                    : PurchaseStatus.PartiallyReceived;
            }
            purchase.RecalculateReceivedFinancials();
            purchase.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
            purchase.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return true;
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Financially posts/approves a received or partially received purchase bill (idempotent if already posted).</summary>
    public async Task<PurchaseView> PostBillAsync(Guid id, long rowVersion, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, id, track: true, cancellationToken);
        EnsureVersion(purchase, rowVersion);
        if (purchase.PostBill(actorId, timeProvider.GetUtcNow().ToUniversalTime()))
        {
            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
        }
        return ToView(purchase, includeCosts, includeSerials);
    }

    /// <summary>Checks whether a payment with the given idempotency key has already been recorded for this purchase.</summary>
    public async Task<bool> HasPaymentIdempotencyKeyAsync(Guid purchaseId, string idempotencyKey, CancellationToken cancellationToken = default) =>
        await FindPaymentByIdempotencyKeyAsync(purchaseId, idempotencyKey, cancellationToken) is not null;

    /// <summary>Loads an existing payment's financial fingerprint for an idempotency key (to verify retries match payload).</summary>
    public async Task<PurchasePaymentIdempotencySnapshot?> FindPaymentByIdempotencyKeyAsync(Guid purchaseId, string idempotencyKey,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.PurchasePayments.AsNoTracking()
            .Where(p => p.PurchaseId == purchaseId && p.IdempotencyKey == idempotencyKey)
            .Select(p => new PurchasePaymentIdempotencySnapshot(p.Amount, p.Method, p.MoneyAccountId))
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>Adds a later payment to a received purchase (the money itself is posted by the Host).</summary>
    public Task<PurchaseView> RecordPaymentAsync(Guid id, decimal amount, long rowVersion, CancellationToken cancellationToken = default) =>
        RecordPaymentAsync(id, new PurchasePaymentRecord(Guid.CreateVersion7(), PurchasePaymentMethod.Cash, null, amount,
            BusinessDay.Today(timeProvider, businessZone), timeProvider.GetUtcNow().ToUniversalTime(), Guid.Empty),
            rowVersion, autoPostBill: true, includeCosts: true, includeSerials: true, cancellationToken);

    /// <summary>Adds a later payment and its ledger entry to a received or partially received purchase atomically.</summary>
    public async Task<PurchaseView> RecordPaymentAsync(Guid id, PurchasePaymentRecord payment, long rowVersion, bool autoPostBill,
        bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default) =>
        (await RecordPaymentTrackedAsync(id, payment, rowVersion, autoPostBill, includeCosts, includeSerials,
            requestedMoneyAccountId: payment.MoneyAccountId, cancellationToken)).Purchase;

    /// <summary>
    /// Adds a later payment and returns whether it was newly recorded (false on idempotent retry with matching payload;
    /// throws 409 IDEMPOTENCY_KEY_CONFLICT when the same key is reused with different payment details).
    /// </summary>
    public async Task<(PurchaseView Purchase, bool RecordedNow)> RecordPaymentTrackedAsync(Guid id, PurchasePaymentRecord payment, long rowVersion,
        bool autoPostBill, bool includeCosts, bool includeSerials, Guid? requestedMoneyAccountId = null, CancellationToken cancellationToken = default)
    {
        var roundedAmount = decimal.Round(payment.Amount, 2);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {id} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, id, track: true, cancellationToken);
            if (!string.IsNullOrWhiteSpace(payment.IdempotencyKey))
            {
                var existing = purchase.Payments.FirstOrDefault(p => string.Equals(p.IdempotencyKey, payment.IdempotencyKey, StringComparison.Ordinal));
                if (existing is not null)
                {
                    if (existing.Amount != roundedAmount
                        || !string.Equals(existing.Method, payment.Method, StringComparison.Ordinal)
                        || (requestedMoneyAccountId is Guid reqAcct && existing.MoneyAccountId != reqAcct))
                    {
                        throw new PurchasingException(409,
                            "This idempotency key was already used with different payment details.",
                            new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return (ToView(purchase, includeCosts, includeSerials), RecordedNow: false);
                }
            }
            EnsureVersion(purchase, rowVersion);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            if (!purchase.IsBillPosted)
            {
                if (!autoPostBill)
                {
                    throw new PurchasingException(403,
                        "This purchase bill must be posted before disbursement. Posting requires Purchasing.PostBill.",
                        new Dictionary<string, object?>
                        {
                            ["code"] = "BILL_POSTING_REQUIRED",
                            ["action"] = "purchase.post_bill",
                            ["requiredPermissions"] = new[] { "Purchasing.PostBill" },
                            ["missingPermissions"] = new[] { "Purchasing.PostBill" }
                        });
                }
                purchase.PostBill(payment.ActorUserAccountId, now);
            }
            purchase.AddPayment(roundedAmount, now);
            var entry = new PurchasePayment
            {
                Id = payment.Id,
                PurchaseId = purchase.Id,
                SellerId = purchase.SellerId,
                Method = payment.Method,
                MoneyAccountId = payment.MoneyAccountId,
                Amount = roundedAmount,
                OccurredOn = payment.OccurredOn,
                PaidAtUtc = payment.PaidAtUtc,
                ActorUserAccountId = payment.ActorUserAccountId,
                IsAdvance = payment.IsAdvance,
                IdempotencyKey = payment.IdempotencyKey,
                Reference = payment.Reference,
                Note = payment.Note
            };
            db.PurchasePayments.Add(entry);
            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (ToView(purchase, includeCosts, includeSerials), RecordedNow: true);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Records the advance payment ledger entry created upon receiving the first batch of a purchase with PaidAmount &gt; 0 from store cash accounts.</summary>
    public async Task<PurchaseView> RecordAdvancePaymentAsync(Guid purchaseId, PurchasePaymentRecord payment,
        bool includeCosts = true, bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {purchaseId} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, purchaseId, track: true, cancellationToken);
            if (purchase.Payments.Any(p => p.Id == payment.Id || (p.IsAdvance && p.IdempotencyKey == payment.IdempotencyKey && payment.IdempotencyKey is not null)))
            {
                await transaction.CommitAsync(cancellationToken);
                return ToView(purchase, includeCosts, includeSerials);
            }
            purchase.MoneyAccountId = payment.MoneyAccountId;
            var entry = new PurchasePayment
            {
                Id = payment.Id,
                PurchaseId = purchase.Id,
                SellerId = purchase.SellerId,
                Method = payment.Method,
                MoneyAccountId = payment.MoneyAccountId,
                Amount = decimal.Round(payment.Amount, 2),
                OccurredOn = payment.OccurredOn,
                PaidAtUtc = payment.PaidAtUtc,
                ActorUserAccountId = payment.ActorUserAccountId,
                IsAdvance = true,
                IdempotencyKey = payment.IdempotencyKey,
                Reference = payment.Reference,
                Note = payment.Note
            };
            db.PurchasePayments.Add(entry);
            purchase.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
            purchase.RowVersion++;
            await SaveChangesCheckedAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToView(purchase, includeCosts, includeSerials);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Deducts a supplier return amount from what is still owed on a received/partially-received purchase (serialized via row lock).</summary>
    public async Task<PurchaseView> ApplyReturnDeductionAsync(Guid id, decimal amount, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {id} FOR UPDATE", cancellationToken);
            var purchase = await LoadAsync(db, id, track: true, cancellationToken);
            purchase.ApplyReturnDeduction(amount, timeProvider.GetUtcNow().ToUniversalTime());
            purchase.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToView(purchase, includeCosts: true, includeSerials: true);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Legacy full-receive helper; kept for direct callers/compensations.</summary>
    public async Task<PurchaseView> MarkReceivedAsync(Guid id, Guid? assemblyId, long? expectedRowVersion = null, CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, id, track: true, cancellationToken);
        if (purchase.Status != PurchaseStatus.Draft)
            throw new PurchasingException(409, "This purchase is no longer a draft.");
        if (expectedRowVersion is long version && purchase.RowVersion != version)
            throw new PurchasingException(409, "The purchase was changed by another user.");
        foreach (var line in purchase.Lines) line.ReceivedQuantity = line.Quantity;
        purchase.Status = PurchaseStatus.Received;
        purchase.ReceivedAtUtc = now;
        purchase.AssemblyId = assemblyId;
        purchase.RecalculateReceivedFinancials();
        purchase.UpdatedAtUtc = now;
        purchase.RowVersion++;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new PurchasingException(409, "This purchase is no longer a draft.");
        }
        return ToView(purchase, includeCosts: true, includeSerials: true);
    }

    /// <summary>Compensating rollback: reverts a single-batch freshly received purchase back to Draft (used by BuildPartPurchaseService).</summary>
    public async Task<PurchaseView?> RevertToDraftAsync(Guid id, long? expectedRowVersion = null, CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var purchase = await LoadAsync(db, id, track: true, cancellationToken);
        if (!PurchaseStatus.IsReceivedOrPartial(purchase.Status)) return null;
        if (expectedRowVersion is long version && purchase.RowVersion != version) return null;
        foreach (var batch in purchase.ReceiptBatches.ToList())
        {
            db.ReceiptBatchLines.RemoveRange(batch.Lines);
            db.ReceiptBatches.Remove(batch);
            purchase.ReceiptBatches.Remove(batch);
        }
        foreach (var line in purchase.Lines)
        {
            line.ReceivedQuantity = 0;
            line.CancelledQuantity = 0;
        }
        purchase.Status = PurchaseStatus.Draft;
        purchase.ReceivedAtUtc = null;
        purchase.AssemblyId = null;
        var advances = purchase.Payments.Where(p => p.IsAdvance).ToList();
        if (advances.Count > 0)
        {
            db.PurchasePayments.RemoveRange(advances);
            foreach (var adv in advances) purchase.Payments.Remove(adv);
        }
        purchase.RecalculateReceivedFinancials();
        purchase.UpdatedAtUtc = now;
        purchase.RowVersion++;
        await SaveChangesCheckedAsync(db, cancellationToken);
        return ToView(purchase, includeCosts: true, includeSerials: true);
    }

    /// <summary>Redacts cost and/or serial fields on an already-loaded purchase view according to caller permissions.</summary>
    public static PurchaseView Redact(PurchaseView view, bool includeCosts, bool includeSerials)
    {
        if (includeCosts && includeSerials) return view;
        var lines = view.Lines.Select(line =>
        {
            List<string> redacted = [];
            if (!includeCosts) redacted.AddRange(["unitCost", "lineTotal"]);
            if (!includeSerials) redacted.Add("serialNumber");
            return line with
            {
                UnitCost = includeCosts ? line.UnitCost : null,
                LineTotal = includeCosts ? line.LineTotal : null,
                SerialNumber = includeSerials ? line.SerialNumber : null,
                RedactedFields = redacted
            };
        }).ToList();
        var payments = (view.Payments ?? []).Select(p => p with
        {
            Amount = includeCosts ? p.Amount : null,
            RedactedFields = includeCosts ? EmptyRedacted : PaymentAmountRedacted
        }).ToList();
        var batches = (view.ReceiptBatches ?? []).Select(b => b with
        {
            BatchTotal = includeCosts ? b.BatchTotal : null,
            RedactedFields = includeCosts ? EmptyRedacted : BatchCostRedacted,
            Lines = b.Lines.Select(bl =>
            {
                List<string> blRedacted = [];
                if (!includeCosts) blRedacted.AddRange(["unitCost", "lineTotal"]);
                if (!includeSerials) blRedacted.Add("serialNumbers");
                return bl with
                {
                    UnitCost = includeCosts ? bl.UnitCost : null,
                    LineTotal = includeCosts ? bl.LineTotal : null,
                    SerialNumbers = includeSerials ? bl.SerialNumbers : [],
                    RedactedFields = blRedacted.Count == 0 ? EmptyRedacted : blRedacted
                };
            }).ToList()
        }).ToList();
        return view with
        {
            Total = includeCosts ? view.Total : null,
            ReceivedTotal = includeCosts ? view.ReceivedTotal : null,
            CancelledTotal = includeCosts ? view.CancelledTotal : null,
            ReturnDeductedAmount = includeCosts ? view.ReturnDeductedAmount : null,
            CreditAppliedAmount = includeCosts ? view.CreditAppliedAmount : null,
            PaidAmount = includeCosts ? view.PaidAmount : null,
            TradeInValue = includeCosts ? view.TradeInValue : null,
            Remaining = includeCosts ? view.Remaining : null,
            Lines = lines,
            Payments = payments,
            ReceiptBatches = batches,
            RedactedFields = includeCosts ? EmptyRedacted : PurchaseViewCostRedacted
        };
    }

    internal static PurchasingException CostPermissionRequired(string action) =>
        new(403, "Viewing cost or balance information requires the Inventory.ViewCosts permission.",
            new Dictionary<string, object?>
            {
                ["code"] = "PERMISSION_REQUIRED",
                ["action"] = action,
                ["requiredPermissions"] = new[] { "Inventory.ViewCosts" },
                ["missingPermissions"] = new[] { "Inventory.ViewCosts" }
            });

    private static void EnsureBatchIdempotencyMatch(Purchase purchase, PurchaseReceiptBatch existingBatch, PurchaseReceiveRequest? request)
    {
        if (request?.Lines is { Count: > 0 } reqLines)
        {
            if (reqLines.Count != existingBatch.Lines.Count)
                throw BatchIdempotencyConflict();
            var existingByLine = existingBatch.Lines.ToDictionary(l => l.PurchaseLineId);
            var seen = new HashSet<Guid>();
            foreach (var reqLine in reqLines)
            {
                if (!seen.Add(reqLine.PurchaseLineId))
                    throw BatchIdempotencyConflict();
                if (!existingByLine.TryGetValue(reqLine.PurchaseLineId, out var existingLine)
                    || existingLine.Quantity != reqLine.Quantity)
                    throw BatchIdempotencyConflict();
                var reqSerials = (reqLine.SerialNumbers ?? [])
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .OrderBy(s => s, StringComparer.OrdinalIgnoreCase)
                    .ToList();
                var existingSerials = existingLine.SerialNumbers
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .OrderBy(s => s, StringComparer.OrdinalIgnoreCase)
                    .ToList();
                if (reqSerials.Count > 0 && !reqSerials.SequenceEqual(existingSerials, StringComparer.OrdinalIgnoreCase))
                    throw BatchIdempotencyConflict();
                if (reqSerials.Count == 0 && existingSerials.Count > 0)
                {
                    var pLine = purchase.Lines.FirstOrDefault(l => l.Id == reqLine.PurchaseLineId);
                    var implicitSingle = pLine is not null && !string.IsNullOrWhiteSpace(pLine.SerialNumber) && reqLine.Quantity == 1
                        && existingSerials.Count == 1
                        && string.Equals(existingSerials[0], pLine.SerialNumber.Trim(), StringComparison.OrdinalIgnoreCase);
                    if (!implicitSingle) throw BatchIdempotencyConflict();
                }
            }
            return;
        }

        // Calling with null/empty Lines ("receive all remaining") using an existing partial batch's key while quantities remain open is a conflict.
        if (purchase.Status == PurchaseStatus.PartiallyReceived)
            throw BatchIdempotencyConflict();
    }

    private static PurchasingException BatchIdempotencyConflict() =>
        new(409, "This idempotency key was already used with different receipt details.",
            new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });

    private static List<string> NormalizeBatchSerials(IReadOnlyList<string>? requested, int quantity, PurchaseLine line)
    {
        if (requested is { Count: > 0 })
        {
            if (requested.Count > quantity)
                throw new PurchasingException(400, "Too many serial numbers for the received quantity.");
            var cleaned = new List<string>(requested.Count);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var raw in requested)
            {
                var sn = TextRules.Optional(raw, PurchaseDraftRules.MaxSerialLength, "Serial number");
                if (sn is null) continue;
                if (!seen.Add(sn))
                    throw new PurchasingException(400, "Duplicate serial numbers in receipt batch.");
                cleaned.Add(sn);
            }
            return cleaned;
        }
        if (quantity == 1 && line.ReceivedQuantity == 0 && !string.IsNullOrWhiteSpace(line.SerialNumber))
            return [line.SerialNumber.Trim()];
        return [];
    }

    private static string ParseStatusFilter(string raw) =>
        PurchaseStatus.All.FirstOrDefault(value => string.Equals(value, raw.Trim(), StringComparison.OrdinalIgnoreCase))
        ?? raw.Trim();

    private static async Task SaveChangesCheckedAsync(PurchasingDbContext db, CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new PurchasingException(409, "The purchase was changed by another user.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new PurchasingException(409, "This payment was already recorded.");
        }
    }

    /// <summary>A PO code ("po-31") matches that purchase; any other text matches the seller's name or phone.</summary>
    private static IQueryable<Purchase> Matching(IQueryable<Purchase> purchases, string search)
    {
        var isCode = PublicCode.TryNormalize(search, PublicCode.Purchase, out var code);
        var namePattern = LikePattern.Contains(search);
        var digits = string.Concat(search.Where(char.IsAsciiDigit));
        return purchases.Where(purchase => (isCode && purchase.Code == code)
            || EF.Functions.ILike(purchase.Seller.Name, namePattern, LikePattern.Escape)
            || (digits.Length >= 3 && purchase.Seller.Phone.Contains(digits)));
    }

    private static async Task<Seller> FindSellerAsync(PurchasingDbContext db, Guid sellerId, CancellationToken cancellationToken) =>
        await db.Sellers.SingleOrDefaultAsync(seller => seller.Id == sellerId, cancellationToken)
            ?? throw new PurchasingException(400, "Choose an existing seller.");

    private static async Task<Purchase> LoadAsync(PurchasingDbContext db, Guid id, bool track, CancellationToken cancellationToken)
    {
        var purchases = db.Purchases
            .Include(purchase => purchase.Seller)
            .Include(purchase => purchase.Lines)
            .Include(purchase => purchase.Payments)
            .Include(purchase => purchase.ReceiptBatches)
                .ThenInclude(batch => batch.Lines)
            .AsQueryable();
        if (!track) purchases = purchases.AsNoTracking();
        return await purchases.AsSplitQuery().SingleOrDefaultAsync(purchase => purchase.Id == id, cancellationToken)
            ?? throw new PurchasingException(404, "Purchase was not found.");
    }

    private static void EnsureVersion(Purchase purchase, long rowVersion)
    {
        if (purchase.RowVersion != rowVersion) throw new PurchasingException(409, "The purchase was changed by another user.");
    }

    internal static PurchaseView ToView(Purchase purchase, bool includeCosts, bool includeSerials)
    {
        var lines = purchase.Lines.OrderBy(line => line.SortOrder).Select(line =>
        {
            List<string> lineRedacted = [];
            if (!includeCosts) lineRedacted.AddRange(["unitCost", "lineTotal"]);
            if (!includeSerials) lineRedacted.Add("serialNumber");
            return new PurchaseLineView(line.Id, line.SortOrder, line.CategoryId, line.ProductId, line.ModelName, line.Condition,
                line.Quantity, includeCosts ? line.UnitCost : null, includeCosts ? line.LineTotal : null, line.Price,
                line.WithBoardExtra, line.AloneExtra, includeSerials ? line.SerialNumber : null, line.PartnerPercent,
                line.PartnerId, line.IsHidden, line.WarrantyLabel, line.HasBox, line.InternalNote, line.Specs,
                line.BrandId, line.CopyPhotosFromItemId, lineRedacted,
                line.ReceivedQuantity, line.CancelledQuantity, line.RemainingQuantity);
        }).ToList();

        var payments = purchase.Payments.OrderBy(p => p.PaidAtUtc).ThenBy(p => p.Id).Select(p =>
            new PurchasePaymentView(p.Id, p.Method, p.MoneyAccountId, includeCosts ? p.Amount : null, p.OccurredOn,
                p.PaidAtUtc, p.ActorUserAccountId, p.IsAdvance, p.Reference, p.Note,
                includeCosts ? EmptyRedacted : PaymentAmountRedacted)).ToList();

        var batches = purchase.ReceiptBatches.OrderBy(b => b.BatchNumber).Select(b =>
            new PurchaseReceiptBatchView(b.Id, b.BatchNumber, b.IdempotencyKey, b.ReceivedByUserAccountId, b.ReceivedAtUtc,
                b.TotalQuantity, includeCosts ? b.BatchTotal : null, b.Notes,
                b.Lines.Select(bl =>
                {
                    List<string> blRedacted = [];
                    if (!includeCosts) blRedacted.AddRange(["unitCost", "lineTotal"]);
                    if (!includeSerials) blRedacted.Add("serialNumbers");
                    return new PurchaseReceiptBatchLineView(bl.Id, bl.PurchaseLineId, bl.Quantity,
                        includeCosts ? bl.UnitCost : null, includeCosts ? bl.LineTotal : null,
                        includeSerials ? bl.SerialNumbers : [],
                        blRedacted.Count == 0 ? EmptyRedacted : blRedacted);
                }).ToList(),
                includeCosts ? EmptyRedacted : BatchCostRedacted)).ToList();

        return new PurchaseView(
            purchase.Id, purchase.Code,
            new SellerSummary(purchase.Seller.Id, purchase.Seller.Kind, purchase.Seller.Name, purchase.Seller.Phone),
            purchase.Kind, purchase.KeepAsBuild, purchase.BuildName, purchase.Status, purchase.PurchaseDate, purchase.Notes,
            includeCosts ? purchase.Total : null,
            purchase.PaymentMethod,
            includeCosts ? purchase.PaidAmount : null,
            includeCosts ? purchase.TradeInValue : null,
            purchase.TradeInNote,
            includeCosts ? purchase.Remaining : null,
            purchase.ReceivedAtUtc, purchase.AssemblyId, purchase.CreatedByUserAccountId, purchase.CreatedAtUtc,
            purchase.UpdatedAtUtc, purchase.RowVersion, lines, purchase.PayFromCash,
            purchase.MoneyAccountId, purchase.IsBillPosted, purchase.BillPostedAtUtc, purchase.BillPostedByUserAccountId,
            purchase.RequiresDisbursementOnReceipt, payments,
            includeCosts ? EmptyRedacted : PurchaseViewCostRedacted,
            includeCosts ? purchase.ReceivedTotal : null,
            includeCosts ? purchase.CancelledTotal : null,
            includeCosts ? purchase.ReturnDeductedAmount : null,
            purchase.CancelledRemainingAtUtc, purchase.CancelledRemainingByUserAccountId,
            batches,
            includeCosts ? purchase.CreditAppliedAmount : null);
    }
}
