using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Money accounts (cash drawer, InstaPay, wallet, bank): list with balances, edit, movements and transfers between accounts.</summary>
public sealed class MoneyAccountService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    public async Task<IReadOnlyList<MoneyAccountView>> ListAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        // Read opening balances and movements in one PostgreSQL statement snapshot.
        var accounts = await db.MoneyAccounts.AsNoTracking().OrderBy(item => item.SortOrder).ThenBy(item => item.Name)
            .Select(item => new { Account = item, Delta = db.MoneyMovements.Where(m => m.AccountId == item.Id).Sum(m => m.Amount) })
            .ToListAsync(cancellationToken);
        return accounts.Select(row => View(row.Account, row.Account.OpeningBalance + row.Delta)).ToList();
    }

    /// <summary>Lists active Cash vaults only (id, name, sort order — zero balances) for pickup cash collection (P06-DEC-04).</summary>
    public async Task<IReadOnlyList<CashAccountOptionView>> ListActiveCashOptionsAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.MoneyAccounts.AsNoTracking()
            .Where(item => item.IsActive && item.Kind == MoneyAccountKind.Cash)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Name)
            .Select(item => new CashAccountOptionView(item.Id, item.Name, item.SortOrder))
            .ToListAsync(cancellationToken);
    }

    public async Task<MoneyAccountView> CreateAsync(MoneyAccountRequest request, CancellationToken cancellationToken = default)
    {
        var account = new MoneyAccount
        {
            Id = Guid.CreateVersion7(), Name = MoneyRules.Name(request.Name), Kind = MoneyRules.Kind(request.Kind),
            OpeningBalance = MoneyRules.Opening(request.OpeningBalance), OpeningDate = request.OpeningDate ?? Today(),
            IsActive = request.IsActive, SortOrder = request.SortOrder, CreatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime()
        };
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        db.MoneyAccounts.Add(account);
        await SaveAsync(db, cancellationToken);
        return View(account, account.OpeningBalance);
    }

    public async Task<MoneyAccountView> UpdateAsync(Guid id, MoneyAccountRequest request, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (!request.IsActive) await LockKindAsync(db, id, cancellationToken);
            else await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM money_accounts WHERE id = {id} FOR NO KEY UPDATE", cancellationToken);
            var account = await db.MoneyAccounts.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new RetailException(404, "The money account was not found.");
            if (request.RowVersion != account.RowVersion) throw new RetailException(409, "The account was changed by another user.");
            var newOpening = MoneyRules.Opening(request.OpeningBalance);
            var movementsSum = await db.MoneyMovements.AsNoTracking().Where(m => m.AccountId == id).SumAsync(m => m.Amount, cancellationToken);
            var newBalance = newOpening + movementsSum;
            if (newBalance < 0m)
                throw new RetailException(409, "Opening balance cannot be reduced below the net outflows of this account.");
            if (account.IsActive && !request.IsActive &&
                !await db.MoneyAccounts.AnyAsync(item => item.Id != id && item.Kind == account.Kind && item.IsActive, cancellationToken))
                throw new RetailException(409, "This is the only active account of its kind, so it cannot be deactivated.");
            account.Name = MoneyRules.Name(request.Name);
            account.OpeningBalance = newOpening;
            account.OpeningDate = request.OpeningDate ?? account.OpeningDate;
            account.IsActive = request.IsActive;
            account.SortOrder = request.SortOrder;
            account.RowVersion++;
            await SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return View(account, newBalance);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Deletes an account that was never used (no movement, no expense) and is not the last active account of its kind, since payments
    /// of that kind would have nowhere to go; any other account is deactivated instead (409).
    /// </summary>
    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockKindAsync(db, id, cancellationToken);
        var account = await db.MoneyAccounts.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new RetailException(404, "The money account was not found.");
        if (await db.MoneyMovements.AnyAsync(item => item.AccountId == id, cancellationToken))
            throw new RetailException(409, "This account has movements, so it cannot be deleted. Deactivate it instead.");
        if (account.IsActive && !await db.MoneyAccounts.AnyAsync(item => item.Id != id && item.Kind == account.Kind && item.IsActive, cancellationToken))
            throw new RetailException(409, "This is the only active account of its kind, so it cannot be deleted.");
        if (await db.StaffSalaries.AnyAsync(s => s.DefaultMoneyAccountId == id, cancellationToken))
            throw new RetailException(409, "This account is in use, so it cannot be deleted. Deactivate it instead.");
        db.MoneyAccounts.Remove(account);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            throw new RetailException(409, "This account is in use, so it cannot be deleted. Deactivate it instead.");
        }
    }

    public async Task<IReadOnlyList<MoneyMovementView>> ListMovementsAsync(Guid accountId, DateOnly? from, DateOnly? to,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (!await db.MoneyAccounts.AnyAsync(item => item.Id == accountId, cancellationToken))
            throw new RetailException(404, "The money account was not found.");
        var query = db.MoneyMovements.AsNoTracking().Where(item => item.AccountId == accountId);
        if (from is not null) query = query.Where(item => item.OccurredOn >= from);
        if (to is not null) query = query.Where(item => item.OccurredOn <= to);
        return (await query.OrderByDescending(item => item.OccurredOn).ThenByDescending(item => item.CreatedAtUtc).Take(500)
                .ToListAsync(cancellationToken))
            .Select(item => new MoneyMovementView(item.Id, item.AccountId, item.Amount, item.Source, item.SourceId, item.Reference,
                item.Note, item.OccurredOn, item.ActorUserAccountId, item.CreatedAtUtc)).ToList();
    }

    /// <summary>Moves money between two different active accounts in one transaction; refused when the source balance is too small.</summary>
    public async Task TransferAsync(MoneyTransferRequest request, Guid actorId, CancellationToken cancellationToken = default)
    {
        var amount = MoneyRules.Amount(request.Amount);
        if (request.FromAccountId == request.ToAccountId) throw new RetailException(400, "Choose two different accounts.");
        var note = OrderRules.Optional(request.Note, 500, "Note");
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        if (request.OperationId == Guid.Empty || amount != request.Amount || amount >= 10_000_000_000_000_000m)
            throw new RetailException(400, "Invalid transfer amount or operation identifier.");
        var entry = new MoneyEntry(MoneySource.TransferOut, request.OperationId ?? Guid.CreateVersion7(), amount, null, note, request.Date ?? Today(), actorId, now);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (request.OperationId is Guid operation)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({operation}::text, 902))", cancellationToken);
                var previous = await db.MoneyMovements.AsNoTracking().Where(m => m.SourceId == operation &&
                    (m.Source == MoneySource.TransferOut || m.Source == MoneySource.TransferIn)).ToListAsync(cancellationToken);
                if (previous.Count > 0)
                {
                    if (previous.Count == 2 && previous.All(m => m.ActorUserAccountId == actorId && m.Note == note &&
                        (request.Date == null || m.OccurredOn == request.Date) && (m.Source == MoneySource.TransferOut
                            ? m.AccountId == request.FromAccountId && m.Amount == -amount
                            : m.AccountId == request.ToAccountId && m.Amount == amount)))
                        return;
                    throw new RetailException(409, "This operation identifier is already in use.");
                }
            }
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM money_accounts WHERE id IN ({request.FromAccountId}, {request.ToAccountId}) ORDER BY id FOR NO KEY UPDATE", cancellationToken);
            await MoneyLedger.PostOutAsync(db, request.FromAccountId, MoneyAccountKind.Cash, entry, cancellationToken);
            await MoneyLedger.PostInAsync(db, request.ToAccountId, MoneyAccountKind.Cash, entry with { Source = MoneySource.TransferIn }, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Refuses (409) when the chosen or default account of the method kind cannot cover the amount; used before receiving a purchase.</summary>
    public async Task EnsureCanPayAsync(string? method, decimal amount, CancellationToken cancellationToken = default, Guid? moneyAccountId = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var account = await MoneyLedger.ResolveAsync(db, moneyAccountId, MoneyRules.KindForMethod(method), cancellationToken, requireKindMatch: true);
        MoneyRules.EnsureCanPay(await MoneyLedger.BalanceAsync(db, account, cancellationToken), decimal.Round(amount, 2));
    }

    /// <summary>Pays the seller of a received purchase from the chosen or default account of the method kind; a repeated call returns the original account without double-posting.</summary>
    public async Task<Guid> PayPurchaseAsync(Guid purchaseId, string code, string? method, decimal amount, DateOnly date, Guid actorId,
        CancellationToken cancellationToken = default, Guid? moneyAccountId = null, string? note = null) =>
        (await PaySellerTrackedAsync(purchaseId, code, method, amount, date, actorId, cancellationToken, moneyAccountId, note)).AccountId;

    /// <summary>Pays the seller a further amount of a received purchase (each payment is its own movement).</summary>
    public Task<Guid> PaySellerAsync(string code, string? method, decimal amount, DateOnly date, Guid actorId, CancellationToken cancellationToken = default,
        Guid? moneyAccountId = null, string? note = null) =>
        PaySellerAsync(Guid.CreateVersion7(), code, method, amount, date, actorId, cancellationToken, moneyAccountId, note);

    /// <summary>Pays the seller using an explicit idempotency key (<paramref name="paymentId"/>) and returns the account used.</summary>
    public async Task<Guid> PaySellerAsync(Guid paymentId, string code, string? method, decimal amount, DateOnly date, Guid actorId,
        CancellationToken cancellationToken = default, Guid? moneyAccountId = null, string? note = null) =>
        (await PaySellerTrackedAsync(paymentId, code, method, amount, date, actorId, cancellationToken, moneyAccountId, note)).AccountId;

    /// <summary>
    /// Pays the seller using an explicit source id (<paramref name="paymentId"/>) and reports whether THIS call posted a new outflow
    /// (<c>PostedNow == true</c>) or matched an already-posted movement (<c>PostedNow == false</c>), including under concurrent races.
    /// </summary>
    public async Task<(Guid AccountId, bool PostedNow)> PaySellerTrackedAsync(Guid paymentId, string code, string? method, decimal amount,
        DateOnly date, Guid actorId, CancellationToken cancellationToken = default, Guid? moneyAccountId = null, string? note = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var existing = await db.MoneyMovements.AsNoTracking()
            .Where(item => item.Source == MoneySource.Purchase && item.SourceId == paymentId)
            .Select(item => (Guid?)item.AccountId)
            .FirstOrDefaultAsync(cancellationToken);
        if (existing is Guid existingAccountId) return (existingAccountId, false);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var entry = new MoneyEntry(MoneySource.Purchase, paymentId, MoneyRules.Amount(amount), code, OrderRules.Optional(note, 500, "Note"),
                date, actorId, timeProvider.GetUtcNow().ToUniversalTime());
            var accountId = await MoneyLedger.PostOutAsync(db, moneyAccountId, MoneyRules.KindForMethod(method), entry, cancellationToken, requireKindMatch: true);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (accountId, true);
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            await transaction.RollbackQuietlyAsync();
            var racedAccountId = await db.MoneyMovements.AsNoTracking()
                .Where(item => item.Source == MoneySource.Purchase && item.SourceId == paymentId)
                .Select(item => (Guid?)item.AccountId)
                .FirstOrDefaultAsync(cancellationToken);
            if (racedAccountId is Guid existingId) return (existingId, false);
            throw;
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Posts an append-only compensating inflow if the Purchasing side failed after money left the account.</summary>
    public async Task CompensatePurchaseOutflowAsync(Guid paymentId, string code, decimal amount, DateOnly date, Guid actorId,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var original = await db.MoneyMovements.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Source == MoneySource.Purchase && item.SourceId == paymentId, cancellationToken);
        if (original is null) return;
        if (await db.MoneyMovements.AnyAsync(item => item.Source == MoneySource.PurchaseReversal && item.SourceId == paymentId, cancellationToken))
            return;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var entry = new MoneyEntry(MoneySource.PurchaseReversal, paymentId, MoneyRules.Amount(amount), code,
                "Compensating reversal: purchase update failed", date, actorId, timeProvider.GetUtcNow().ToUniversalTime());
            await MoneyLedger.PostInAsync(db, original.AccountId, MoneyAccountKind.Cash, entry, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    // Competing deactivations/deletions must not both see the other account as a fallback.
    private static Task LockKindAsync(RetailDbContext db, Guid id, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM money_accounts WHERE kind = (SELECT kind FROM money_accounts WHERE id = {id}) ORDER BY id FOR NO KEY UPDATE", ct);

    private DateOnly Today() => BusinessDay.Today(timeProvider, businessZone);

    private static MoneyAccountView View(MoneyAccount item, decimal balance) => new(item.Id, item.Name, item.Kind, item.OpeningBalance,
        item.OpeningDate, item.IsActive, item.SortOrder, decimal.Round(balance, 2), item.RowVersion);

    private static async Task SaveAsync(RetailDbContext db, CancellationToken cancellationToken)
    {
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            throw new RetailException(409, "An account with this name already exists.");
        }
    }
}
