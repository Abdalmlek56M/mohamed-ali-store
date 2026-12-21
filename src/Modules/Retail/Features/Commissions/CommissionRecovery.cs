using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

public sealed partial class CommissionService
{
    // Cash was actually received. Never rewrite a payout, net it against new earnings or touch payroll.
    public async Task<CommissionRecoveryView> RecoverAsync(Guid beneficiaryId, Guid entryId, CommissionRecoveryRequest request,
        Guid actorId, CancellationToken cancellationToken = default)
    {
        if (request.OperationId == Guid.Empty)
            throw RecoveryError(400, "RECOVERY_KEY_CONFLICT", "A recovery operation identifier is required.");
        if (request.Amount <= 0m || request.Amount != decimal.Round(request.Amount, 2) || request.Amount >= 10_000_000_000_000_000m)
            throw RecoveryError(400, "RECOVERY_INVALID_AMOUNT", "Enter a positive recovery amount with at most two decimals.");
        var note = OrderRules.Optional(request.Note, 500, "Note");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        // Serialize replay keys across entries, then serialize all installments for the same reversal.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({request.OperationId}::text, 904))", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM commission_ledger_entries WHERE id = {entryId} AND beneficiary_id = {beneficiaryId} FOR UPDATE", cancellationToken);
        var reversal = await db.CommissionLedgerEntries.AsNoTracking()
            .SingleOrDefaultAsync(e => e.Id == entryId && e.BeneficiaryId == beneficiaryId, cancellationToken);
        if (reversal is null)
            throw RecoveryError(404, "RECOVERY_NOT_ELIGIBLE", "The commission reversal was not found.");
        if (reversal.EntryType != CommissionEntryType.Reversal || reversal.Status != CommissionEntryStatus.ReversedAfterPayoutReview
            || reversal.ReversedPaidAmount <= 0m)
            throw RecoveryError(409, "RECOVERY_NOT_ELIGIBLE", "Only paid reversed commissions can be recovered.");

        var prior = await db.MoneyMovements.AsNoTracking()
            .SingleOrDefaultAsync(m => m.Source == MoneySource.CommissionRecovery && m.SourceId == request.OperationId, cancellationToken);
        if (prior is not null)
        {
            if (prior.CommissionReversalId != entryId || prior.ActorUserAccountId != actorId ||
                prior.AccountId != request.MoneyAccountId || prior.Amount != request.Amount || prior.Note != note)
                throw RecoveryError(409, "RECOVERY_KEY_CONFLICT", "This operation identifier is already in use.");
            return new(prior.SourceId, entryId, prior.AccountId, prior.Amount, prior.OccurredOn, prior.Note, actorId, prior.CreatedAtUtc);
        }

        var received = await db.MoneyMovements.Where(m => m.CommissionReversalId == entryId).SumAsync(m => m.Amount, cancellationToken);
        if (request.Amount > reversal.ReversedPaidAmount - received)
            throw RecoveryError(409, "RECOVERY_EXCEEDS_REMAINING", "Recovery exceeds the remaining paid portion.");
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM money_accounts WHERE id = {request.MoneyAccountId} FOR NO KEY UPDATE", cancellationToken);
        if (!await db.MoneyAccounts.AnyAsync(a => a.Id == request.MoneyAccountId && a.IsActive, cancellationToken))
            throw RecoveryError(409, "RECOVERY_INVALID_ACCOUNT", "Select an active recovery account.");
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        now = now.AddTicks(-(now.Ticks % 10)); // PostgreSQL timestamps use microseconds, including on replay.
        var date = BusinessDay.Of(now, businessZone);
        await MoneyLedger.PostInAsync(db, request.MoneyAccountId, MoneyAccountKind.Cash,
            new MoneyEntry(MoneySource.CommissionRecovery, request.OperationId, request.Amount,
                CommissionRules.FormatAgreementReference(reversal.AgreementId), note, date, actorId, now, entryId), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return new(request.OperationId, entryId, request.MoneyAccountId, request.Amount, date, note, actorId, now);
    }

    private static RetailException RecoveryError(int status, string code, string message) =>
        new(status, message, extensions: new Dictionary<string, object?> { ["code"] = code });

    private static async Task<Dictionary<Guid, decimal>> RecoveriesForPageAsync(RetailDbContext db,
        IEnumerable<CommissionLedgerEntry> entries, CancellationToken ct)
    {
        var ids = entries.Where(e => e.EntryType == CommissionEntryType.Reversal && e.ReversedPaidAmount > 0m)
            .Select(e => e.Id).ToArray();
        if (ids.Length == 0) return [];
        return await db.MoneyMovements.AsNoTracking()
            .Where(m => m.CommissionReversalId.HasValue && ids.Contains(m.CommissionReversalId.Value))
            .GroupBy(m => m.CommissionReversalId!.Value)
            .Select(g => new { Id = g.Key, Total = g.Sum(m => m.Amount) })
            .ToDictionaryAsync(row => row.Id, row => row.Total, ct);
    }
}
