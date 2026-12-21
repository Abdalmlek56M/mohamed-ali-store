using HardwareStore.Common.Domain;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

public sealed record PurchaseReceived(PurchaseView Purchase, ReceiptResult Items, PurchaseReceiptBatchView? Batch = null);

/// <summary>
/// Receives a purchase into stock in one or more DEC-12 batches. It spans four modules (Purchasing purchase, Storefront warranty list,
/// Catalog spec schema, Retail stock), so it lives in Host per architecture decision 11.
/// </summary>
public sealed class PurchaseReceiptService(PurchaseService purchases, InventoryUnitService inventory, AssemblyService assemblies,
    StoreSettingsService settings, CategorySpecService categorySpecs, MoneyAccountService money, StockPhotoCopyService photoCopies,
    TimeProvider timeProvider, TimeZoneInfo businessZone, CommissionService? commissions = null, ILogger<PurchaseReceiptService>? logger = null)
{
    private readonly ILogger<PurchaseReceiptService> _logger = logger ?? NullLogger<PurchaseReceiptService>.Instance;

    public async Task<PurchaseReceived> ReceiveAsync(Guid purchaseId, Guid actorId, CancellationToken cancellationToken = default,
        bool includeCosts = true, bool includeSerials = true, long? expectedRowVersion = null, bool canDisburse = true,
        PurchaseReceiveRequest? request = null)
    {
        var effectiveRequest = expectedRowVersion is long rv && request?.RowVersion is null
            ? (request ?? new PurchaseReceiveRequest()) with { RowVersion = rv }
            : request;

        // Serialize receiving with draft edits, cancellations, commission creation, and concurrent same-key retries on this purchase.
        await using var _ = await purchases.AcquireCoordinationLockAsync(purchaseId, cancellationToken);

        // Pre-flight check on fresh locked purchase state before mutating.
        var snapshot = await purchases.GetAsync(purchaseId, cancellationToken, includeCosts: true, includeSerials: true);
        if (!string.IsNullOrWhiteSpace(effectiveRequest?.IdempotencyKey))
        {
            var existingBatch = (snapshot.ReceiptBatches ?? [])
                .FirstOrDefault(b => string.Equals(b.IdempotencyKey, effectiveRequest.IdempotencyKey.Trim(), StringComparison.Ordinal));
            if (existingBatch is not null)
            {
                // Always verify payload match via ReserveReceiptBatchAsync (throws 409 IDEMPOTENCY_KEY_CONFLICT on mismatch).
                var replayed = await purchases.ReserveReceiptBatchAsync(purchaseId, effectiveRequest, actorId, cancellationToken);
                var existingReceipt = await inventory.GetReceiptResultAsync(replayed.Batch.Id, includeCosts, includeSerials, cancellationToken);
                var redactedExisting = PurchaseService.Redact(replayed.Purchase, includeCosts, includeSerials);
                var redactedBatch = (redactedExisting.ReceiptBatches ?? []).FirstOrDefault(b => b.Id == replayed.Batch.Id);
                return new PurchaseReceived(redactedExisting, existingReceipt, redactedBatch);
            }
        }
        if (!PurchaseStatus.IsOpenForReceiving(snapshot.Status))
            throw new PurchasingException(409, $"Purchase {snapshot.Code} is {snapshot.Status} and can no longer be changed.");
        if (effectiveRequest?.RowVersion is long reqVersion && snapshot.RowVersion != reqVersion)
            throw new PurchasingException(409, "The purchase was changed by another user.");

        var isFirstBatchSnapshot = (snapshot.ReceiptBatches?.Count ?? 0) == 0;
        var paidAmount = snapshot.PaidAmount ?? 0m;
        var payKind = snapshot.PayFromCash ? PurchaseRules.MoneyMethodOf(snapshot.PaymentMethod) : null;
        if (isFirstBatchSnapshot && paidAmount > 0 && payKind is not null)
        {
            if (!canDisburse)
            {
                throw new PurchasingException(403,
                    "Disbursing cash when receiving a purchase requires the Finance.Disburse permission.",
                    new Dictionary<string, object?>
                    {
                        ["code"] = "PERMISSION_REQUIRED",
                        ["action"] = "purchase.receive_with_disbursement",
                        ["requiredPermissions"] = new[] { "Purchasing.ReceiveGoods", "Finance.Disburse" },
                        ["missingPermissions"] = new[] { "Finance.Disburse" }
                    });
            }
            await money.EnsureCanPayAsync(payKind, paidAmount, cancellationToken, snapshot.MoneyAccountId);
        }

        // Validate warranty labels & category specs before reserving batch quantities.
        var warranties = await WarrantyChoice.LoadOptionsAsync(settings, cancellationToken);
        var resolvedMetaByLineId = new Dictionary<Guid, (string? Label, int? Months, IReadOnlyDictionary<string, string> Specs)>();
        foreach (var line in snapshot.Lines)
        {
            var (label, months) = WarrantyChoice.Resolve(warranties, line.WarrantyLabel);
            var specs = await categorySpecs.CheckValuesAsync(line.CategoryId, line.Specs, cancellationToken);
            resolvedMetaByLineId[line.Id] = (label, months, specs);
        }

        // Step 1: Atomically reserve batch quantities under FOR UPDATE row lock in Purchasing.
        var reserved = await purchases.ReserveReceiptBatchAsync(purchaseId, effectiveRequest, actorId, cancellationToken);
        if (reserved.AlreadyExists)
        {
            var existingReceipt = await inventory.GetReceiptResultAsync(reserved.Batch.Id, includeCosts, includeSerials, cancellationToken);
            var redactedExisting = PurchaseService.Redact(reserved.Purchase, includeCosts, includeSerials);
            var redactedBatch = (redactedExisting.ReceiptBatches ?? []).FirstOrDefault(b => b.Id == reserved.Batch.Id);
            return new PurchaseReceived(redactedExisting, existingReceipt, redactedBatch);
        }

        var receiptLines = new List<ReceiptLine>(reserved.Lines.Count);
        var batchSourceLines = new List<PurchaseLineView>(reserved.Lines.Count);
        foreach (var item in reserved.Lines)
        {
            var line = item.PurchaseLine;
            var (label, months, specs) = resolvedMetaByLineId[line.Id];
            var singleSerial = item.SerialNumbers.Count == 1 && item.Quantity == 1 ? item.SerialNumbers[0] : null;
            receiptLines.Add(new ReceiptLine(line.ModelName, line.Condition, item.Quantity, line.UnitCost ?? 0m, line.Price, line.CategoryId,
                line.ProductId, line.WithBoardExtra, line.AloneExtra, singleSerial, line.PartnerPercent, label, months,
                line.HasBox, line.IsHidden, line.InternalNote, specs, line.PartnerId, line.BrandId,
                PurchaseLineId: line.Id, SerialNumbers: item.SerialNumbers));
            batchSourceLines.Add(line with { Quantity = item.Quantity });
        }

        var source = new ReceiptSource(reserved.Purchase.Seller.Name, reserved.Purchase.Seller.Kind, reserved.Purchase.Kind, reserved.Purchase.PurchaseDate);
        Guid? createdReceiptId = null;
        Guid? createdAssemblyId = null;
        bool accruedCommissions = false;
        bool paidMoney = false;
        DateOnly payDay = default;
        ReceiptResult receipt;
        PurchaseView finalPurchase = reserved.Purchase;
        try
        {
            var batchKey = reserved.Batch.IdempotencyKey ?? $"batch:{reserved.Batch.Id:N}";
            receipt = await inventory.ReceiveAsync(
                new ReceiveRequest(reserved.Purchase.Id, reserved.Batch.Notes ?? reserved.Purchase.Notes, source, receiptLines,
                    ReceiptId: reserved.Batch.Id, BatchNumber: reserved.Batch.BatchNumber, IdempotencyKey: batchKey),
                actorId, cancellationToken, includeCosts, includeSerials);
            if (receipt.CreatedNow)
            {
                createdReceiptId = receipt.ReceiptId;
                if (commissions is not null)
                {
                    var batchUnits = await inventory.GetReceiptCommissionUnitsAsync(receipt.ReceiptId, cancellationToken);
                    var accruedCount = await commissions.AccrueForPurchaseReceiptAsync(
                        reserved.Purchase.Id, reserved.Batch.Id, batchUnits, actorId, cancellationToken);
                    accruedCommissions = accruedCount > 0;
                }
            }

            if (reserved.Purchase.KeepAsBuild)
            {
                var unitIds = receipt.Items.SelectMany(item => item.Units).Select(unit => unit.Id).ToList();
                var build = await assemblies.CreateAssemblyAsync(
                    new AssemblyCreateRequest(reserved.Purchase.BuildName ?? $"PC {reserved.Purchase.Code}", unitIds),
                    cancellationToken: cancellationToken);
                createdAssemblyId = build.Id;
                finalPurchase = await purchases.SetAssemblyIdAsync(reserved.Purchase.Id, build.Id, cancellationToken);
            }

            // Advance payment & trade-in apply ONCE on the very first batch only (DEC-12: never repeated on subsequent batches).
            // Use reserved.Batch.Id as the MoneyMovement SourceId so if a prior Batch 1 failed and was compensated, a fresh retry still deducts cash!
            var lockedPaidAmount = reserved.Purchase.PaidAmount ?? 0m;
            var lockedPayKind = reserved.Purchase.PayFromCash ? PurchaseRules.MoneyMethodOf(reserved.Purchase.PaymentMethod) : null;
            if (reserved.IsFirstBatch && lockedPaidAmount > 0 && lockedPayKind is not null)
            {
                paidAmount = lockedPaidAmount;
                var now = timeProvider.GetUtcNow().ToUniversalTime();
                payDay = BusinessDay.Of(now, businessZone);
                var usedAccountId = await money.PayPurchaseAsync(reserved.Batch.Id, reserved.Purchase.Code, lockedPayKind, lockedPaidAmount, payDay, actorId,
                    cancellationToken, reserved.Purchase.MoneyAccountId);
                paidMoney = true;
                finalPurchase = await purchases.RecordAdvancePaymentAsync(reserved.Purchase.Id,
                    new PurchasePaymentRecord(reserved.Batch.Id, lockedPayKind, usedAccountId, lockedPaidAmount, payDay, now, actorId,
                        IsAdvance: true, IdempotencyKey: $"advance:{reserved.Batch.Id:N}"),
                    includeCosts: true, includeSerials: true, cancellationToken);
            }
        }
        catch
        {
            if (paidMoney)
            {
                try { await money.CompensatePurchaseOutflowAsync(reserved.Batch.Id, reserved.Purchase.Code, paidAmount, payDay, actorId, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not reverse advance payment for batch {BatchId} of purchase {PurchaseId}.", reserved.Batch.Id, reserved.Purchase.Id); }
            }
            if (createdAssemblyId is Guid aid)
            {
                try { await assemblies.RollbackDraftBuildAsync(aid, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not roll back draft build {AssemblyId} for purchase {PurchaseId}.", aid, reserved.Purchase.Id); }
            }
            if (accruedCommissions && commissions is not null)
            {
                try { await commissions.RollbackUnpaidForReceiptBatchAsync(reserved.Batch.Id, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not roll back commission accruals for batch {BatchId} of purchase {PurchaseId}.", reserved.Batch.Id, reserved.Purchase.Id); }
            }
            if (createdReceiptId is Guid rid)
            {
                try { await inventory.RollbackUnreceivedReceiptAsync(rid, CancellationToken.None); }
                catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not roll back receipt {ReceiptId} for purchase {PurchaseId}.", rid, reserved.Purchase.Id); }
            }
            try { await purchases.RollbackReceiptBatchAsync(reserved.Purchase.Id, reserved.Batch.Id, CancellationToken.None); }
            catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not roll back receipt batch {BatchId} for purchase {PurchaseId}.", reserved.Batch.Id, reserved.Purchase.Id); }
            throw;
        }

        try
        {
            await CopyPhotosAsync(batchSourceLines, receiptLines, receipt.Items, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Photo copy failed after receiving batch {BatchId} of purchase {PurchaseId}; inventory and payment remain committed.", reserved.Batch.Id, reserved.Purchase.Id);
        }

        var redacted = PurchaseService.Redact(finalPurchase, includeCosts, includeSerials);
        var finalBatch = (redacted.ReceiptBatches ?? []).FirstOrDefault(b => b.Id == reserved.Batch.Id);
        return new PurchaseReceived(redacted, receipt, finalBatch);
    }

    /// <summary>Receipt items come in line order, merging identical-lot <c>New</c> lines into a single item.</summary>
    private async Task CopyPhotosAsync(IReadOnlyList<PurchaseLineView> lines, IReadOnlyList<ReceiptLine> receiptLines,
        IReadOnlyList<StockItemAdminView> items, CancellationToken cancellationToken)
    {
        var next = 0;
        var newLotTargets = new Dictionary<string, (Guid ItemId, Guid? SourceItemId)>(StringComparer.Ordinal);
        var pendingCopies = new List<(Guid SourceItemId, IReadOnlyList<Guid> TargetItemIds)>();
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var lotKey = StockItemRules.NewLotSignature(receiptLines[i]);
            if (lotKey is not null)
            {
                if (newLotTargets.TryGetValue(lotKey, out var existingLot))
                {
                    if (existingLot.SourceItemId is null && line.CopyPhotosFromItemId is Guid laterSource)
                        newLotTargets[lotKey] = (existingLot.ItemId, laterSource);
                    continue;
                }
                if (next < items.Count)
                {
                    newLotTargets[lotKey] = (items[next].Id, line.CopyPhotosFromItemId);
                    next++;
                }
                continue;
            }
            var count = StockItemRules.UnitsPerItem(line.Condition, line.Quantity).Count;
            var created = items.Skip(next).Take(count).Select(item => item.Id).ToList();
            next += count;
            if (line.CopyPhotosFromItemId is Guid sourceId && created.Count > 0)
                pendingCopies.Add((sourceId, created));
        }
        foreach (var (_, (itemId, sourceId)) in newLotTargets)
            if (sourceId is Guid sid) pendingCopies.Add((sid, [itemId]));
        foreach (var (sourceId, targetIds) in pendingCopies)
            await photoCopies.CopyAsync(sourceId, targetIds, cancellationToken);
    }
}
