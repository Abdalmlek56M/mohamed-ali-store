using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>Every minute, ends due order reservations (release or flag, per order) and notifies auto-cancelled customers.</summary>
public sealed class ReservationExpiryJob(IServiceScopeFactory scopeFactory, StoreChanges changes, ILogger<ReservationExpiryJob> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await RunOnceAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogError(exception, "Order reservation expiry failed."); }
        }
    }

    public async Task RunOnceAsync(CancellationToken cancellationToken)
    {
        using var scope = scopeFactory.CreateScope();
        var fulfillment = scope.ServiceProvider.GetRequiredService<OrderFulfillmentService>();
        var (handled, autoCancelled) = await fulfillment.ExpireDueReservationsAsync(cancellationToken);
        if (handled == 0 && autoCancelled.Count == 0) return;
        changes.Publish(autoCancelled.Count > 0
            ? StoreChanges.Area.Catalog | StoreChanges.Area.Orders
            : StoreChanges.Area.Orders);
        if (autoCancelled.Count == 0) return;

        var outbox = scope.ServiceProvider.GetRequiredService<IdentityEmailOutboxWriter>();
        var links = scope.ServiceProvider.GetRequiredService<OrderLinks>();
        var notifications = scope.ServiceProvider.GetRequiredService<CustomerNotificationService>();
        foreach (var order in autoCancelled)
        {
            try
            {
                await OrderNotifications.AddAsync(notifications, order, cancellationToken);
                await OrderEmails.QueueAsync(outbox, links, order, OrderEmailMessage.Cancelled, cancellationToken,
                    cancellationReason: "انتهت مدة حجز الطلب تلقائياً");
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested) { throw; }
            catch (Exception exception)
            {
                logger.LogError(exception, "Failed to notify customer after auto-cancelling expired reservation for order {OrderReference}.", order.Reference);
            }
        }
    }
}
