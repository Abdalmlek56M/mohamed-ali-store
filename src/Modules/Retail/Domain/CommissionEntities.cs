namespace HardwareStore.Modules.Retail;

/// <summary>
/// A registered direct item commission beneficiary (Employee or Broker) for FUT-07.
/// Never creates a login account, never grants roles, and is independent of financing partners.
/// </summary>
public sealed class CommissionBeneficiary
{
    public Guid Id { get; set; }
    public required string Kind { get; set; }
    public required string Name { get; set; }
    public string? Phone { get; set; }
    /// <summary>Optional link to an existing employee UserAccountId (for reporting only; grants zero login or permissions).</summary>
    public Guid? UserAccountId { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Notes { get; set; }
    public string? IdempotencyKey { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
}

/// <summary>
/// One manually entered direct commission agreement bound to a purchase line and/or specific inventory unit.
/// Multiple active agreements may coexist on the same line or unit for the same or different beneficiaries.
/// </summary>
public sealed class ItemCommissionAgreement
{
    public Guid Id { get; set; }
    public Guid BeneficiaryId { get; set; }
    public Guid? PurchaseId { get; set; }
    public Guid? PurchaseLineId { get; set; }
    public Guid? UnitId { get; set; }
    public required string Basis { get; set; }
    public decimal? RatePercent { get; set; }
    public decimal? FixedAmount { get; set; }
    public required string Status { get; set; } = CommissionAgreementStatus.Active;
    public string? Notes { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? CancelIdempotencyKey { get; set; }
    public Guid CreatedByUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset? CancelledAtUtc { get; set; }
    public Guid? CancelledByUserAccountId { get; set; }
    public long RowVersion { get; set; } = 1;
}

/// <summary>
/// Append-only commission accrual or reversal entry tied to a concrete agreement, unit, and source event.
/// Separated strictly from payouts; unique per (AgreementId, UnitId, EntryType, SourceEventId).
/// </summary>
public sealed class CommissionLedgerEntry
{
    public Guid Id { get; set; }
    public Guid AgreementId { get; set; }
    public Guid BeneficiaryId { get; set; }
    public Guid? UnitId { get; set; }
    public Guid? PurchaseId { get; set; }
    public Guid? PurchaseLineId { get; set; }
    public Guid? OrderId { get; set; }
    public required string Basis { get; set; }
    public decimal BasisAmount { get; set; }
    public decimal? RatePercent { get; set; }
    public decimal? FixedAmount { get; set; }
    public decimal Amount { get; set; }
    public decimal PaidAmount { get; set; }
    /// <summary>For Reversal entries, the exact portion of the original accrual that had already been disbursed and requires owner review.</summary>
    public decimal ReversedPaidAmount { get; set; }
    public required string EntryType { get; set; }
    public required string Status { get; set; }
    public required string SourceEventType { get; set; }
    public Guid SourceEventId { get; set; }
    public Guid? ReversedEntryId { get; set; }
    public string? Note { get; set; }
    public Guid ActorUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}

/// <summary>Explicit manual payout disbursed to a commission beneficiary from a store money account (never auto-posted on accrual).</summary>
public sealed class CommissionPayout
{
    public Guid Id { get; set; }
    public Guid BeneficiaryId { get; set; }
    public decimal Amount { get; set; }
    public required string Method { get; set; }
    public Guid MoneyAccountId { get; set; }
    public DateOnly OccurredOn { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? Reference { get; set; }
    public string? Note { get; set; }
    public Guid ActorUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
