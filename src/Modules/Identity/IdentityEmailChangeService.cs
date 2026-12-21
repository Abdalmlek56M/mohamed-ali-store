using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace HardwareStore.Modules.Identity;

public sealed record EmailChangeRequestInput(string? NewEmail);

public sealed record EmailChangeResult(string Status, DateTimeOffset ExpiresAtUtc);

/// <summary>
/// Changing the sign-in email: the request endpoint requires a step-up code (proving the current
/// address), then a one-time link sent to the new address completes the change.
/// </summary>
public sealed class IdentityEmailChangeService(
    IDbContextFactory<IdentityDbContext> contextFactory,
    IdentityEmailOutboxWriter outboxWriter,
    ISecurityAuditTransactionWriter auditWriter,
    IdentityLinks links,
    TimeProvider timeProvider)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    public async Task<EmailChangeResult> RequestAsync(
        Guid accountId,
        EmailChangeRequestInput input,
        CancellationToken cancellationToken = default,
        string? language = null)
    {
        var (originalEmail, normalizedNewEmail) = NormalizeEmail(input.NewEmail);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var committed = false;
        try
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var account = await db.UserAccounts
                .FromSqlInterpolated($"SELECT * FROM user_accounts WHERE id = {accountId} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (account is null || !account.IsActive || account.MergedIntoAccountId is not null ||
                await HasActiveRestrictionAsync(db, account.Id, now, cancellationToken))
                throw new IdentityException(401, "The account is not active.");
            await db.Entry(account).Reference(item => item.Person).LoadAsync(cancellationToken);

            if (string.Equals(account.NormalizedEmail, normalizedNewEmail, StringComparison.Ordinal))
                throw new IdentityException(400, "The new email matches the current email.");
            if (await db.UserAccounts.AnyAsync(
                    item => item.NormalizedEmail == normalizedNewEmail && item.Id != accountId, cancellationToken))
                throw new IdentityException(409, "This email is already used by another account.");

            await db.EmailChangeRequests
                .Where(request => request.UserAccountId == accountId &&
                                  request.ConsumedAtUtc == null &&
                                  request.RevokedAtUtc == null)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(request => request.RevokedAtUtc, now)
                    .SetProperty(request => request.RowVersion, request => request.RowVersion + 1),
                    cancellationToken);

            var tokenBytes = RandomNumberGenerator.GetBytes(32);
            var token = WebEncoders.Base64UrlEncode(tokenBytes);
            var requestRow = new IdentityEmailChangeRequest
            {
                Id = Guid.CreateVersion7(),
                UserAccountId = accountId,
                NewEmail = originalEmail,
                NormalizedNewEmail = normalizedNewEmail,
                TokenHash = SHA256.HashData(tokenBytes),
                CreatedAtUtc = now,
                ExpiresAtUtc = now.Add(Lifetime)
            };
            db.EmailChangeRequests.Add(requestRow);
            await db.SaveChangesAsync(cancellationToken);

            var url = new UriBuilder(links.EmailChange)
            {
                Fragment = $"token={Uri.EscapeDataString(token)}"
            }.Uri;
            outboxWriter.Enqueue(db, IdentityEmailOutboxWriter.EmailChangeKind, accountId,
                new OutboxEmailChangePayload(requestRow.NewEmail, account.Person.FullName, url.ToString(), language));
            await db.SaveChangesAsync(cancellationToken);
            await WriteAuditAsync(db, transaction, accountId, "Identity.EmailChange.Requested",
                new { requestId = requestRow.Id }, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            committed = true;
            return new EmailChangeResult("Pending", requestRow.ExpiresAtUtc);
        }
        catch
        {
            if (!committed)
                await SafeRollbackAsync(transaction);
            throw;
        }
    }

    public async Task<string> ConfirmAsync(string? token, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token))
            throw new IdentityException(400, "A verification token is required.");
        byte[] tokenBytes;
        try
        {
            tokenBytes = WebEncoders.Base64UrlDecode(token);
        }
        catch (FormatException)
        {
            throw new IdentityException(400, "The verification token is invalid.");
        }
        var hash = SHA256.HashData(tokenBytes);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var committed = false;
        try
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var request = await db.EmailChangeRequests
                .FromSqlInterpolated($"SELECT * FROM identity_email_change_requests WHERE token_hash = {hash} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken)
                ?? throw new IdentityException(400, "The verification token is invalid.");
            if (request.ConsumedAtUtc is not null || request.RevokedAtUtc is not null)
                throw new IdentityException(400, "The verification token was already used.");
            if (request.ExpiresAtUtc <= now)
                throw new IdentityException(400, "The verification token expired.");
            if (request.Attempts >= 5)
                throw new IdentityException(400, "Too many verification attempts.");

            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({request.NormalizedNewEmail}, 1))",
                cancellationToken);
            var account = await db.UserAccounts
                .FromSqlInterpolated($"SELECT * FROM user_accounts WHERE id = {request.UserAccountId} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken)
                ?? throw new IdentityException(400, "The account was not found.");
            await db.Entry(account).Reference(item => item.Person).LoadAsync(cancellationToken);
            if (!account.IsActive || account.MergedIntoAccountId is not null ||
                await HasActiveRestrictionAsync(db, account.Id, now, cancellationToken))
                throw new IdentityException(401, "The account is not active.");
            if (await db.UserAccounts.AnyAsync(
                    item => item.NormalizedEmail == request.NormalizedNewEmail && item.Id != account.Id,
                    cancellationToken))
            {
                request.Attempts++;
                request.RowVersion++;
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                committed = true;
                throw new IdentityException(409, "This email is already used by another account.");
            }

            var previousNormalizedEmail = account.NormalizedEmail;
            account.Email = request.NewEmail;
            account.NormalizedEmail = request.NormalizedNewEmail;
            if (account.Person is not null) account.Person.Email = request.NewEmail;
            account.IsEmailVerified = true;
            account.AuthorizationVersion++;
            request.ConsumedAtUtc = now;
            request.RowVersion++;
            await db.AuthSessions
                .Where(session => session.UserAccountId == account.Id && session.RevokedAtUtc == null)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(session => session.RevokedAtUtc, now)
                    .SetProperty(session => session.RevokeReason, "EmailChanged")
                    .SetProperty(session => session.RowVersion, session => session.RowVersion + 1),
                    cancellationToken);
            await db.EmailCodes
                .Where(code => code.NormalizedEmail == previousNormalizedEmail &&
                               code.UsedAtUtc == null &&
                               code.RevokedAtUtc == null)
                .ExecuteUpdateAsync(setters => setters.SetProperty(code => code.RevokedAtUtc, now),
                    cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await WriteAuditAsync(db, transaction, account.Id, "Identity.EmailChange.Completed",
                new { requestId = request.Id }, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            committed = true;
            return "Completed";
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            if (!committed)
                await SafeRollbackAsync(transaction);
            throw new IdentityException(409, "This email is already used by another account.");
        }
        catch
        {
            if (!committed)
                await SafeRollbackAsync(transaction);
            throw;
        }
    }

    private static Task<bool> HasActiveRestrictionAsync(
        IdentityDbContext db,
        Guid accountId,
        DateTimeOffset now,
        CancellationToken cancellationToken) =>
        db.AccountRestrictions.AsNoTracking().AnyAsync(
            restriction => restriction.UserAccountId == accountId &&
                           restriction.RevokedAtUtc == null &&
                           (restriction.Type == AccountRestrictionType.Ban ||
                            (restriction.Type == AccountRestrictionType.Suspension &&
                             (restriction.ExpiresAtUtc == null || restriction.ExpiresAtUtc > now))),
            cancellationToken);

    private async Task WriteAuditAsync(
        IdentityDbContext db,
        IDbContextTransaction transaction,
        Guid actorId,
        string eventType,
        object metadata,
        CancellationToken cancellationToken) =>
        await auditWriter.WriteAsync(
            new SecurityAuditEntry(eventType, "Succeeded", "User",
                ActorUserAccountId: actorId,
                SubjectUserAccountId: actorId,
                SafeMetadata: JsonSerializer.Serialize(metadata)),
            db.Database.GetDbConnection(),
            transaction.GetDbTransaction(),
            cancellationToken);

    private static (string Original, string Normalized) NormalizeEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email))
            throw new IdentityException(400, "A new email is required.");
        var trimmed = email.Trim().Normalize(NormalizationForm.FormC);
        if (trimmed.Length > 255 || !new EmailAddressAttribute().IsValid(trimmed))
            throw new IdentityException(400, "The new email is invalid.");
        return (trimmed, IdentityLoginService.NormalizeIdentifier(trimmed));
    }

    private static async Task SafeRollbackAsync(IDbContextTransaction transaction)
    {
        try { await transaction.RollbackAsync(CancellationToken.None); }
        catch { /* preserve original failure */ }
    }
}

