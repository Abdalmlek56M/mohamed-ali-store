namespace HardwareStore.Modules.Retail;

public sealed record StocktakeCreateRequest(string? Title, string? Notes);
public sealed record StocktakeScanRequest(string? Code, Guid? UnitId = null);
public sealed record StocktakeCompleteRequest(string? Notes, long RowVersion);

public sealed record StocktakeSummaryView(Guid Id, string Code, string? Title, string Status, string? Notes,
    int ExpectedCount, int MatchedCount, int MissingCount, int ExtraCount,
    DateTimeOffset CreatedAtUtc, DateTimeOffset? CompletedAtUtc, long RowVersion);

public sealed record StocktakeScanView(Guid Id, Guid? UnitId, string ScannedCode, string? ItemCode, string? ItemName,
    string? SerialNumber, string? Condition, string Outcome, DateTimeOffset ScannedAtUtc);

public sealed record StocktakeMissingUnitView(Guid UnitId, string StockItemCode, string Name, string Condition,
    string? SerialNumber, decimal? AcquisitionCost);

public sealed record StocktakeScanResult(StocktakeScanView? Scan, bool Duplicate, string Message,
    int ExpectedCount, int MatchedCount, int MissingCount, int ExtraCount);

public sealed record StocktakeDetailView(StocktakeSummaryView Session,
    IReadOnlyList<StocktakeScanView> Scans,
    IReadOnlyList<StocktakeMissingUnitView> MissingUnits);
