using HardwareStore.Modules.Identity.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace HardwareStore.Modules.Identity;

public sealed record RetentionCounts(int ExpiredCodes, int DeliveredCodeMessages);

/// <summary>Only expired authentication codes and delivered OTP emails. No user, device or audit history.</summary>
public sealed class IdentityRetention(IDbContextFactory<IdentityDbContext> factory, TimeProvider clock)
{
    public const int BatchSize = 500;
    private static readonly TimeSpan CodeAge = TimeSpan.FromDays(7);
    private static readonly TimeSpan DeliveryAge = TimeSpan.FromDays(30);

    public async Task<RetentionCounts> RunAsync(bool preview, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        var expiredBefore = now - CodeAge;
        var deliveredBefore = now - DeliveryAge;
        await using var db = await factory.CreateDbContextAsync(ct);
        var codes = db.EmailCodes.Where(c => c.ExpiresAtUtc < expiredBefore);
        var delivered = db.EmailOutbox.Where(m => m.Kind == IdentityEmailOutboxWriter.EmailCodeKind &&
            m.Status == IdentityEmailOutboxStatus.Sent && m.ProcessedAtUtc < deliveredBefore && m.ProcessingAtUtc == null);

        if (preview) return new(await codes.CountAsync(ct), await delivered.CountAsync(ct));
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var codeIds = codes.OrderBy(c => c.ExpiresAtUtc).ThenBy(c => c.Id).Take(BatchSize).Select(c => c.Id);
        var messageIds = delivered.OrderBy(m => m.ProcessedAtUtc).ThenBy(m => m.Id).Take(BatchSize).Select(m => m.Id);
        var removedCodes = await codes.Where(c => codeIds.Contains(c.Id)).ExecuteDeleteAsync(ct);
        var removedMessages = await delivered.Where(m => messageIds.Contains(m.Id)).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
        return new(removedCodes, removedMessages);
    }
}

/// <summary>Opt-in. Bound the work per run and do not process a backlog in a tight loop.</summary>
public sealed class IdentityRetentionJob(IdentityRetention retention, TimeProvider clock, ILogger<IdentityRetentionJob> logger,
    IdentityRetentionOptions options) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                var counts = await retention.RunAsync(options.PreviewOnly, stoppingToken);
                logger.LogInformation("Identity retention preview={Preview} expired={Expired} delivered={Delivered}",
                    options.PreviewOnly, counts.ExpiredCodes, counts.DeliveredCodeMessages);
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                logger.LogError(error, "Identity retention batch failed");
            }
        }
    }
}

public sealed record IdentityRetentionOptions(bool PreviewOnly);
