using System.Runtime.CompilerServices;

/// <summary>Single API process. Only opaque invalidation keys leave this process, never orders, customer or stock records.</summary>
public sealed class StoreChanges
{
    [Flags]
    public enum Area { None = 0, Catalog = 1, Content = 2, Orders = 4, Settings = 8 }

    private sealed record Snapshot(string Catalog, string Content, string Orders, string Settings)
    {
        public TaskCompletionSource Changed { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private readonly object _gate = new();
    private TaskCompletionSource _scheduleChanged = new(TaskCreationOptions.RunContinuationsAsynchronously);
    // Capture BEFORE reading the schedule. A write during the queries completes this same task.
    internal Task ScheduleChanged => Volatile.Read(ref _scheduleChanged).Task;
    private Snapshot _current = new(Key(), Key(), Key(), Key());
    private static string Key() => Guid.NewGuid().ToString("N");
    private Snapshot Current => Volatile.Read(ref _current);
    public string CatalogKey => Current.Catalog;
    public string ContentKey => Current.Content;
    public string SettingsKey => Current.Settings;

    /// <summary>Waits until any change is published after the current snapshot (used by internal background coordinators).</summary>
    public Task WaitForChangeAsync(CancellationToken cancellationToken) =>
        Current.Changed.Task.WaitAsync(cancellationToken);

    public void Publish(Area areas)
    {
        if (areas == Area.None) return;
        lock (_gate)
        {
            var previous = Current;
            Volatile.Write(ref _current, new Snapshot(
                areas.HasFlag(Area.Catalog) ? Key() : previous.Catalog,
                areas.HasFlag(Area.Content) ? Key() : previous.Content,
                areas.HasFlag(Area.Orders) ? Key() : previous.Orders,
                areas.HasFlag(Area.Settings) ? Key() : previous.Settings));
            previous.Changed.TrySetResult();
            if ((areas & (Area.Catalog | Area.Content)) != 0)
            {
                var signal = _scheduleChanged;
                Volatile.Write(ref _scheduleChanged, new(TaskCreationOptions.RunContinuationsAsynchronously));
                signal.TrySetResult();
            }
        }
    }

    public static Area Affected(PathString path)
    {
        const string retail = "/api/v1/admin/retail/";
        if (path.StartsWithSegments("/api/v1/admin/system/reset"))
            return Area.Catalog | Area.Content | Area.Orders | Area.Settings;
        if (path.StartsWithSegments("/api/v1/admin/system/trash"))
            return Area.Catalog | Area.Content;
        if (path.StartsWithSegments("/api/v1/admin/content/offers")) return Area.Catalog | Area.Content;
        if (path.StartsWithSegments("/api/v1/admin/content")) return Area.Content;
        if (path.StartsWithSegments("/api/v1/admin/catalog")) return Area.Catalog | Area.Settings;
        if (path.StartsWithSegments("/api/v1/admin/storefront/settings", out var settingSegment))
            return AffectsCatalogSettings(settingSegment) ? Area.Catalog | Area.Settings : Area.Settings;
        if (path.StartsWithSegments("/api/v1/admin/storefront/customizer", out var customizerSegment))
            return customizerSegment.StartsWithSegments("/publish") || customizerSegment.StartsWithSegments("/rollback")
                ? Area.Settings | Area.Content
                : Area.None;
        if (path.StartsWithSegments(retail + "stock-items") || path.StartsWithSegments(retail + "assemblies") ||
            path.StartsWithSegments(retail + "stock-import") || path.StartsWithSegments(retail + "supplier-returns") ||
            path.StartsWithSegments(retail + "units") ||
            (path.StartsWithSegments(retail + "stocktakes") && path.Value!.EndsWith("/complete", StringComparison.OrdinalIgnoreCase)) ||
            (path.StartsWithSegments("/api/v1/admin/purchasing/purchases") && path.Value!.EndsWith("/receive", StringComparison.OrdinalIgnoreCase)))
            return Area.Catalog;
        if (path.StartsWithSegments(retail + "orders") || path.StartsWithSegments(retail + "pos/sales") ||
            path.StartsWithSegments(retail + "returns") || path.StartsWithSegments("/api/v1/orders/mine"))
            return Area.Catalog | Area.Orders;
        if (path.StartsWithSegments("/api/v1/orders") || path.StartsWithSegments("/api/v1/track") ||
            path.StartsWithSegments("/api/v1/requests") || path.StartsWithSegments("/api/v1/admin/requests"))
            return Area.Orders;
        return Area.None;
    }

    private static bool AffectsCatalogSettings(PathString section) =>
        section.StartsWithSegments("/payment") ||
        section.StartsWithSegments("/sales") ||
        section.StartsWithSegments("/controls") ||
        section.StartsWithSegments("/shipping") ||
        section.StartsWithSegments("/language") ||
        section.StartsWithSegments("/warranty-options");

    public async IAsyncEnumerable<string> Listen(bool staff, [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        var last = "";
        while (!cancellationToken.IsCancellationRequested)
        {
            var state = Current;
            var revision = $"{state.Catalog}.{state.Content}.{state.Settings}.{(staff ? state.Orders : "")}";
            if (revision != last)
            {
                last = revision;
                yield return revision;
            }
            var heartbeat = false;
            try { await state.Changed.Task.WaitAsync(TimeSpan.FromSeconds(20), cancellationToken); }
            catch (TimeoutException) { heartbeat = true; }
            if (heartbeat) yield return last;
        }
    }
}
