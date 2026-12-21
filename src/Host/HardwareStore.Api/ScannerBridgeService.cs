using System.Collections.Concurrent;
using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;

/// <summary>
/// Ephemeral, cryptographically paired Phone-to-PC barcode scanner bridge.
/// Tokens are 256-bit CSPRNG, strictly scoped to pushing serial strings into one live staff session,
/// never grant any read/write database permission, and expire automatically after 15 minutes.
/// </summary>
public sealed class ScannerBridgeService(TimeProvider timeProvider)
{
    private static readonly TimeSpan SessionTtl = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan MaxSessionLifetime = TimeSpan.FromMinutes(30);
    private const int MaxSessionsPerUser = 5;
    private const int MaxEventsPerSession = 200;
    private const int MaxCodeLength = 64;

    private readonly ConcurrentDictionary<string, ScannerSession> _sessions = new(StringComparer.Ordinal);

    public ScannerSessionView CreateSession(Guid ownerUserId)
    {
        var now = timeProvider.GetUtcNow();
        PruneExpired(now);

        // Cap active sessions per staff user by evicting their oldest one if at limit.
        var userSessions = _sessions
            .Where(kv => kv.Value.OwnerUserId == ownerUserId)
            .OrderBy(kv => kv.Value.CreatedAtUtc)
            .ToList();
        while (userSessions.Count >= MaxSessionsPerUser)
        {
            var oldest = userSessions[0];
            userSessions.RemoveAt(0);
            if (_sessions.TryRemove(oldest.Key, out var evicted)) evicted.Close();
        }

        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var session = new ScannerSession(ownerUserId, now, now.Add(SessionTtl), now.Add(MaxSessionLifetime));
        _sessions[token] = session;
        return new ScannerSessionView(token, session.ExpiresAtUtc);
    }

    public ScannerStatusView? GetStatusAndMarkConnected(string token)
    {
        if (!TryGetActive(token, out var session)) return null;
        session.MarkMobileConnected(timeProvider.GetUtcNow());
        return new ScannerStatusView(true, session.ExpiresAtUtc);
    }

    public ScannerPushOutcome PushCode(string token, string rawCode)
    {
        var clean = CleanCode(rawCode);
        if (clean is null) return new ScannerPushOutcome(ScannerPushStatus.InvalidCode, null);
        if (!TryGetActive(token, out var session)) return new ScannerPushOutcome(ScannerPushStatus.NotFound, null);
        var now = timeProvider.GetUtcNow();
        var (status, evt) = session.AddEvent(clean, now, MaxEventsPerSession);
        return evt is null
            ? new ScannerPushOutcome(status, null)
            : new ScannerPushOutcome(ScannerPushStatus.Ok, new ScannerPushResult(evt.Seq, evt.Code, evt.ReceivedAtUtc));
    }

    public async Task<ScannerEventsView?> PollEventsAsync(string token, Guid ownerUserId, int sinceSeq, CancellationToken ct)
    {
        if (!TryGetOwnedActive(token, ownerUserId, out var session)) return null;

        var (immediate, waiter) = session.SnapshotOrWait(sinceSeq);
        if (immediate is not null) return immediate;

        // Long-poll up to 15 seconds so scans arrive on the PC within <50ms with zero Cloudflare/Nginx SSE buffering.
        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            await waiter!.WaitAsync(timeoutCts.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // Normal 15s long-poll tick — return current status cleanly.
        }

        return TryGetOwnedActive(token, ownerUserId, out var refreshed)
            ? refreshed.SnapshotSince(sinceSeq)
            : new ScannerEventsView(false, timeProvider.GetUtcNow(), false, []);
    }

    public bool CloseSession(string token, Guid ownerUserId)
    {
        if (!_sessions.TryGetValue(token, out var session) || session.OwnerUserId != ownerUserId)
            return false;
        if (_sessions.TryRemove(token, out var removed))
        {
            removed.Close();
            return true;
        }
        return false;
    }

    private bool TryGetActive(string token, out ScannerSession session)
    {
        session = null!;
        if (string.IsNullOrWhiteSpace(token) || token.Length > 128) return false;
        if (!_sessions.TryGetValue(token, out var found)) return false;
        var now = timeProvider.GetUtcNow();
        if (found.IsClosed || now >= found.ExpiresAtUtc)
        {
            if (_sessions.TryRemove(token, out var expired)) expired.Close();
            return false;
        }
        session = found;
        return true;
    }

    private bool TryGetOwnedActive(string token, Guid ownerUserId, out ScannerSession session)
    {
        if (!TryGetActive(token, out session)) return false;
        return session.OwnerUserId == ownerUserId;
    }

    private void PruneExpired(DateTimeOffset now)
    {
        foreach (var (key, session) in _sessions)
        {
            if (session.IsClosed || now >= session.ExpiresAtUtc)
            {
                if (_sessions.TryRemove(key, out var expired)) expired.Close();
            }
        }
    }

    private static string? CleanCode(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        if (trimmed.Length == 0 || trimmed.Length > MaxCodeLength) return null;
        foreach (var ch in trimmed)
        {
            if (char.IsControl(ch)) return null;
        }
        return trimmed;
    }

    private sealed class ScannerSession(Guid ownerUserId, DateTimeOffset createdAtUtc, DateTimeOffset expiresAtUtc, DateTimeOffset hardCapUtc)
    {
        private readonly object _gate = new();
        private readonly List<ScannerEventView> _events = [];
        private TaskCompletionSource<bool> _signal = NewSignal();
        private bool _mobileConnected;
        private bool _closed;
        private DateTimeOffset _expiresAtUtc = expiresAtUtc;

        public Guid OwnerUserId { get; } = ownerUserId;
        public DateTimeOffset CreatedAtUtc { get; } = createdAtUtc;
        public bool IsClosed { get { lock (_gate) return _closed; } }
        public DateTimeOffset ExpiresAtUtc { get { lock (_gate) return _expiresAtUtc; } }

        public void MarkMobileConnected(DateTimeOffset now)
        {
            lock (_gate)
            {
                if (_closed) return;
                var wasConnected = _mobileConnected;
                _mobileConnected = true;
                ExtendSlidingLocked(now);
                if (!wasConnected) SignalLocked();
            }
        }

        public (ScannerPushStatus Status, ScannerEventView? Event) AddEvent(string code, DateTimeOffset now, int maxEvents)
        {
            lock (_gate)
            {
                if (_closed) return (ScannerPushStatus.NotFound, null);
                if (_events.Count >= maxEvents) return (ScannerPushStatus.CapacityReached, null);
                _mobileConnected = true;
                ExtendSlidingLocked(now);
                var evt = new ScannerEventView(_events.Count + 1, code, now);
                _events.Add(evt);
                SignalLocked();
                return (ScannerPushStatus.Ok, evt);
            }
        }

        public (ScannerEventsView? Immediate, Task? Waiter) SnapshotOrWait(int sinceSeq)
        {
            lock (_gate)
            {
                var list = _events.Where(e => e.Seq > sinceSeq).ToList();
                if (_closed || list.Count > 0)
                    return (new ScannerEventsView(!_closed, _expiresAtUtc, _mobileConnected, list), null);
                return (null, _signal.Task);
            }
        }

        public ScannerEventsView SnapshotSince(int sinceSeq)
        {
            lock (_gate)
            {
                var list = _events.Where(e => e.Seq > sinceSeq).ToList();
                return new ScannerEventsView(!_closed, _expiresAtUtc, _mobileConnected, list);
            }
        }

        public void Close()
        {
            lock (_gate)
            {
                _closed = true;
                SignalLocked();
            }
        }

        private void ExtendSlidingLocked(DateTimeOffset now)
        {
            var next = now.Add(SessionTtl);
            _expiresAtUtc = next <= hardCapUtc ? next : hardCapUtc;
        }

        private void SignalLocked()
        {
            var prev = _signal;
            _signal = NewSignal();
            prev.TrySetResult(true);
        }

        private static TaskCompletionSource<bool> NewSignal() =>
            new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}

public enum ScannerPushStatus { Ok, NotFound, InvalidCode, CapacityReached }
public sealed record ScannerPushOutcome(ScannerPushStatus Status, ScannerPushResult? Result);
public sealed record ScannerSessionView(string Token, DateTimeOffset ExpiresAtUtc);
public sealed record ScannerStatusView(bool Active, DateTimeOffset ExpiresAtUtc);
public sealed record ScannerPushRequest(string Code);
public sealed record ScannerPushResult(int Seq, string Code, DateTimeOffset ReceivedAtUtc);
public sealed record ScannerEventView(int Seq, string Code, DateTimeOffset ReceivedAtUtc);
public sealed record ScannerEventsView(bool Active, DateTimeOffset ExpiresAtUtc, bool MobileConnected, IReadOnlyList<ScannerEventView> Events);
