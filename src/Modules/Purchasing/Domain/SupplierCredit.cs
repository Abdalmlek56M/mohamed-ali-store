namespace HardwareStore.Modules.Purchasing;

public static class SupplierCreditEntryType
{
    public const string Issued = "Issued";
    public const string Applied = "Applied";
    public const string Reversed = "Reversed";
    public static readonly IReadOnlyList<string> All = [Issued, Applied, Reversed];
}

/// <summary>
/// Append-only supplier credit ledger entry (DEC-14). Positive for <see cref="SupplierCreditEntryType.Issued"/>,
/// negative for <see cref="SupplierCreditEntryType.Applied"/> or <see cref="SupplierCreditEntryType.Reversed"/>.
/// Never auto-deducted, never shared across suppliers, and never posts a cash movement.
/// </summary>
public sealed class SupplierCreditEntry
{
    public Guid Id { get; set; }
    public Guid SellerId { get; set; }
    public required string EntryType { get; set; }
    /// <summary>Signed movement: positive when issued, negative when applied to a purchase or reversed.</summary>
    public decimal Amount { get; set; }
    public Guid? SourceSupplierReturnId { get; set; }
    public Guid? PurchaseId { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? Reference { get; set; }
    public string? Note { get; set; }
    public Guid ActorUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
