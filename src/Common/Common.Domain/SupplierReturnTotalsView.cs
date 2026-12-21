namespace HardwareStore.Common.Domain;

/// <summary>
/// Full-history supplier return aggregates separated by settlement method (never capped to a page or recent window).
/// Monetary totals are <c>null</c> (never <c>0</c>) when the caller lacks <c>Inventory.ViewCosts</c>.
/// </summary>
public sealed record SupplierReturnTotalsView(
    int TotalCount,
    decimal? TotalAmount,
    int RefundToAccountCount,
    decimal? RefundToAccountTotal,
    int DeductFromOwedCount,
    decimal? DeductFromOwedTotal,
    int CreditNoteCount,
    decimal? CreditNoteTotal,
    IReadOnlyList<string> RedactedFields);
