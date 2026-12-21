using System.Security.Cryptography;
using System.Text;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace HardwareStore.Modules.Purchasing;

/// <summary>
/// DEC-14 Supplier Credit Ledger: real per-supplier credit balance issued from supplier CreditNote returns,
/// explicitly applied by an authorized user to later purchases of the same supplier with row-level concurrency locks,
/// never auto-deducted, never shared across suppliers, and never posting cash vault movements.
/// </summary>
public sealed class SupplierCreditService(IDbContextFactory<PurchasingDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    private static readonly IReadOnlyList<string> EmptyRedacted = [];
    private static readonly IReadOnlyList<string> EntryCostRedacted = ["amount"];
    private static readonly IReadOnlyList<string> LedgerCostRedacted = ["availableCredit", "issuedTotal", "usedTotal", "reversedTotal"];

    /// <summary>Issues supplier credit linked to a supplier CreditNote return (idempotent per sourceSupplierReturnId).</summary>
    public async Task<SupplierCreditEntryView> IssueFromSupplierReturnAsync(Guid sellerId, Guid sourceSupplierReturnId, decimal amount,
        string? reference, string? note, Guid actorId, CancellationToken cancellationToken = default, bool includeCosts = true)
    {
        var rounded = decimal.Round(amount, 2);
        if (rounded <= 0)
            throw new PurchasingException(400, "A credit note amount must be greater than zero.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sellers WHERE id = {sellerId} FOR UPDATE", cancellationToken);
            if (!await db.Sellers.AsNoTracking().AnyAsync(s => s.Id == sellerId, cancellationToken))
                throw new PurchasingException(404, "Seller was not found.");

            var existing = await db.SupplierCreditEntries.AsNoTracking()
                .SingleOrDefaultAsync(e => e.EntryType == SupplierCreditEntryType.Issued && e.SourceSupplierReturnId == sourceSupplierReturnId, cancellationToken);
            if (existing is not null)
            {
                await transaction.CommitAsync(cancellationToken);
                return MapEntry(existing, includeCosts);
            }

            var entry = new SupplierCreditEntry
            {
                Id = Guid.CreateVersion7(),
                SellerId = sellerId,
                EntryType = SupplierCreditEntryType.Issued,
                Amount = rounded,
                SourceSupplierReturnId = sourceSupplierReturnId,
                Reference = TextRules.Optional(reference, 120, "Reference"),
                Note = TextRules.Optional(note, 500, "Note"),
                ActorUserAccountId = actorId,
                CreatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime()
            };
            db.SupplierCreditEntries.Add(entry);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                var raced = await db.SupplierCreditEntries.AsNoTracking()
                    .SingleAsync(e => e.EntryType == SupplierCreditEntryType.Issued && e.SourceSupplierReturnId == sourceSupplierReturnId, cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return MapEntry(raced, includeCosts);
            }
            await transaction.CommitAsync(cancellationToken);
            return MapEntry(entry, includeCosts);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>
    /// Returns a seller's full-history credit balance summary (computed via SQL aggregates, never capped)
    /// and a server-paginated page of append-only ledger entries.
    /// </summary>
    public async Task<SupplierCreditLedgerView> GetLedgerAsync(Guid sellerId, bool includeCosts = true,
        CancellationToken cancellationToken = default, int? page = null, int? pageSize = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (!await db.Sellers.AsNoTracking().AnyAsync(s => s.Id == sellerId, cancellationToken))
            throw new PurchasingException(404, "Seller was not found.");

        var summaryRows = await db.SupplierCreditEntries.AsNoTracking()
            .Where(e => e.SellerId == sellerId)
            .GroupBy(e => e.EntryType)
            .Select(g => new
            {
                EntryType = g.Key,
                Count = g.Count(),
                Sum = g.Sum(e => (decimal?)e.Amount) ?? 0m
            })
            .ToListAsync(cancellationToken);

        decimal issued = 0m, used = 0m, reversed = 0m, available = 0m;
        var totalEntries = 0;
        foreach (var row in summaryRows)
        {
            totalEntries += row.Count;
            available += row.Sum;
            if (row.EntryType == SupplierCreditEntryType.Issued) issued += row.Sum;
            else if (row.EntryType == SupplierCreditEntryType.Applied) used += -row.Sum;
            else if (row.EntryType == SupplierCreditEntryType.Reversed) reversed += -row.Sum;
        }
        issued = decimal.Round(issued, 2);
        used = decimal.Round(used, 2);
        reversed = decimal.Round(reversed, 2);
        available = decimal.Round(available, 2);

        var (normalizedPage, normalizedSize) = PageRequest.Of(page ?? 1, pageSize ?? 50);
        var entries = await db.SupplierCreditEntries.AsNoTracking()
            .Where(e => e.SellerId == sellerId)
            .OrderByDescending(e => e.CreatedAtUtc).ThenByDescending(e => e.Id)
            .Skip((normalizedPage - 1) * normalizedSize)
            .Take(normalizedSize)
            .ToListAsync(cancellationToken);

        return new SupplierCreditLedgerView(
            sellerId,
            includeCosts ? available : null,
            includeCosts ? issued : null,
            includeCosts ? used : null,
            includeCosts ? reversed : null,
            entries.Select(e => MapEntry(e, includeCosts)).ToList(),
            includeCosts ? EmptyRedacted : LedgerCostRedacted,
            normalizedPage, normalizedSize, totalEntries);
    }

    /// <summary>
    /// Explicitly applies available credit of the purchase's own supplier against the remaining balance of a received/partially-received purchase.
    /// Locks both the purchase and seller rows (FOR UPDATE) to prevent concurrent double-spending of the last available credit.
    /// Produces zero cash/vault movements.
    /// </summary>
    public async Task<PurchaseView> ApplyToPurchaseAsync(Guid purchaseId, ApplySupplierCreditRequest request, Guid actorId,
        bool includeCosts = true, bool includeSerials = true, CancellationToken cancellationToken = default)
    {
        var amount = decimal.Round(request.Amount, 2);
        if (amount <= 0)
            throw new PurchasingException(400, "The credit amount must be greater than zero.");
        var idempotencyKey = TextRules.Optional(request.IdempotencyKey, 128, "Idempotency key");
        var note = TextRules.Optional(request.Note, 500, "Note");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM purchases WHERE id = {purchaseId} FOR UPDATE", cancellationToken);
            var purchase = await db.Purchases
                .Include(p => p.Seller)
                .Include(p => p.Lines)
                .Include(p => p.Payments)
                .Include(p => p.ReceiptBatches).ThenInclude(b => b.Lines)
                .AsSplitQuery()
                .SingleOrDefaultAsync(p => p.Id == purchaseId, cancellationToken)
                ?? throw new PurchasingException(404, "Purchase was not found.");

            // Lock the seller row to serialize concurrent credit applications across all purchases of the same supplier.
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sellers WHERE id = {purchase.SellerId} FOR UPDATE", cancellationToken);

            if (idempotencyKey is not null)
            {
                var existingApply = await db.SupplierCreditEntries.AsNoTracking()
                    .SingleOrDefaultAsync(e => e.SellerId == purchase.SellerId && e.IdempotencyKey == idempotencyKey, cancellationToken);
                if (existingApply is not null)
                {
                    if (existingApply.PurchaseId != purchase.Id)
                        throw new PurchasingException(409, "This credit application idempotency key was already used on another purchase.");
                    if (Math.Abs(existingApply.Amount) != amount)
                    {
                        throw new PurchasingException(409,
                            "This credit application idempotency key was already used with a different amount.",
                            new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return PurchaseService.ToView(purchase, includeCosts, includeSerials);
                }
            }

            if (purchase.RowVersion != request.RowVersion)
                throw new PurchasingException(409, "The purchase was changed by another user.");

            if (!PurchaseStatus.IsReceivedOrPartial(purchase.Status))
                throw new PurchasingException(409, "Only a received purchase can apply supplier credit.");

            if (amount > purchase.Remaining)
                throw new PurchasingException(400, "The credit amount exceeds what is still owed on this purchase.");

            var availableCredit = decimal.Round(
                await db.SupplierCreditEntries.AsNoTracking()
                    .Where(e => e.SellerId == purchase.SellerId)
                    .SumAsync(e => (decimal?)e.Amount, cancellationToken) ?? 0m, 2);

            if (amount > availableCredit)
            {
                throw new PurchasingException(409, "The supplier does not have enough available credit.",
                    new Dictionary<string, object?> { ["code"] = "INSUFFICIENT_SUPPLIER_CREDIT" });
            }

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var today = BusinessDay.Of(now, businessZone);
            purchase.ApplySupplierCredit(amount, now);

            var creditEntry = new SupplierCreditEntry
            {
                Id = Guid.CreateVersion7(),
                SellerId = purchase.SellerId,
                EntryType = SupplierCreditEntryType.Applied,
                Amount = -amount,
                PurchaseId = purchase.Id,
                IdempotencyKey = idempotencyKey,
                Reference = purchase.Code,
                Note = note,
                ActorUserAccountId = actorId,
                CreatedAtUtc = now
            };
            db.SupplierCreditEntries.Add(creditEntry);

            var paymentEntry = new PurchasePayment
            {
                Id = Guid.CreateVersion7(),
                PurchaseId = purchase.Id,
                SellerId = purchase.SellerId,
                Method = PurchasePaymentMethod.CreditApplied,
                MoneyAccountId = null, // No cash/vault movement!
                Amount = amount,
                OccurredOn = today,
                PaidAtUtc = now,
                ActorUserAccountId = actorId,
                IsAdvance = false,
                IdempotencyKey = BuildPaymentIdempotencyKey(idempotencyKey),
                Reference = creditEntry.Id.ToString("N")[..12],
                Note = note ?? "Supplier credit applied"
            };
            db.PurchasePayments.Add(paymentEntry);
            purchase.RowVersion++;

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
                throw new PurchasingException(409, "This credit application was already recorded.");
            }

            await transaction.CommitAsync(cancellationToken);
            return PurchaseService.ToView(purchase, includeCosts, includeSerials);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    private static string? BuildPaymentIdempotencyKey(string? idempotencyKey)
    {
        if (idempotencyKey is null) return null;
        if (idempotencyKey.Length <= 121) return $"credit:{idempotencyKey}";
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(idempotencyKey)));
        return $"credit:{hash}";
    }

    private static SupplierCreditEntryView MapEntry(SupplierCreditEntry e, bool includeCosts) =>
        new(e.Id, e.SellerId, e.EntryType, includeCosts ? e.Amount : null, e.SourceSupplierReturnId, e.PurchaseId,
            e.Reference, e.Note, e.ActorUserAccountId, e.CreatedAtUtc, includeCosts ? EmptyRedacted : EntryCostRedacted);
}
