namespace HardwareStore.Modules.Retail;

public static class StocktakeStatus
{
    public const string Open = "Open";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
}

public static class StocktakeScanOutcome
{
    public const string Matched = "Matched";
    public const string Unexpected = "Unexpected";
    public const string Unknown = "Unknown";
}

/// <summary>One physical inventory counting session (barcode stocktake).</summary>
public sealed class StocktakeSession
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public string? Title { get; set; }
    public required string Status { get; set; } = StocktakeStatus.Open;
    public string? Notes { get; set; }
    public int ExpectedCount { get; set; }
    public int MatchedCount { get; set; }
    public int MissingCount { get; set; }
    public int ExtraCount { get; set; }
    public Guid CreatedByUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public Guid? CompletedByUserAccountId { get; set; }
    public DateTimeOffset? CompletedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
    /// <summary>Snapshot of missing units persisted when the session completes so historical reports never drift.</summary>
    public List<StocktakeMissingSnapshot> MissingSnapshot { get; set; } = [];
    public List<StocktakeScan> Scans { get; set; } = [];
}

public sealed record StocktakeMissingSnapshot(Guid UnitId, string StockItemCode, string Name, string Condition,
    string? SerialNumber, decimal? AcquisitionCost);

/// <summary>One barcode/serial scan recorded inside a stocktake session.</summary>
public sealed class StocktakeScan
{
    public Guid Id { get; set; }
    public Guid SessionId { get; set; }
    public Guid? UnitId { get; set; }
    public Guid? StockItemId { get; set; }
    public required string ScannedCode { get; set; }
    public string? ItemCode { get; set; }
    public string? ItemName { get; set; }
    public string? SerialNumber { get; set; }
    public string? Condition { get; set; }
    public required string Outcome { get; set; } = StocktakeScanOutcome.Matched;
    public Guid ScannedByUserAccountId { get; set; }
    public DateTimeOffset ScannedAtUtc { get; set; }
    public StocktakeSession Session { get; set; } = null!;
}
