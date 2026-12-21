namespace HardwareStore.Modules.Retail;

public sealed record CommissionBeneficiaryRequest(string? Kind, string? Name, string? Phone = null, Guid? UserAccountId = null,
    bool IsActive = true, string? Notes = null, long? RowVersion = null, string? IdempotencyKey = null);

public sealed record CommissionBeneficiaryView(Guid Id, string Kind, string Name, string? Phone, Guid? UserAccountId,
    bool IsActive, string? Notes, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, long RowVersion);

public sealed record ItemCommissionAgreementRequest(Guid BeneficiaryId, Guid? PurchaseId, Guid? PurchaseLineId, Guid? UnitId,
    string? Basis, decimal? RatePercent = null, decimal? FixedAmount = null, string? Notes = null,
    string? IdempotencyKey = null, long? PurchaseRowVersion = null);

public sealed record CommissionCancelAgreementRequest(long RowVersion, string? IdempotencyKey = null);

public sealed record ItemCommissionAgreementView(Guid Id, Guid BeneficiaryId, string BeneficiaryName, string BeneficiaryKind,
    Guid? PurchaseId, Guid? PurchaseLineId, Guid? UnitId, string Basis, string AccrualTrigger,
    decimal? RatePercent, decimal? FixedAmount, string Status, string? Notes,
    Guid CreatedByUserAccountId, DateTimeOffset CreatedAtUtc, DateTimeOffset? CancelledAtUtc, long RowVersion,
    IReadOnlyList<string>? RedactedFields = null,
    string? PurchaseCode = null, string? ItemCode = null, string? ItemName = null, string? AgreementReference = null);

public sealed record CommissionPreviewItemRequest(Guid? BeneficiaryId, string? BeneficiaryName, string? Basis,
    decimal? RatePercent = null, decimal? FixedAmount = null);

public sealed record CommissionPreviewRequest(Guid? PurchaseLineId, Guid? UnitId, decimal UnitCost, decimal SalePrice = 0m,
    decimal DiscountAmount = 0m, decimal DirectExpenseAmount = 0m, IReadOnlyList<CommissionPreviewItemRequest>? Proposed = null);

public sealed record CommissionPreviewLineView(Guid? AgreementId, bool IsExisting, Guid? BeneficiaryId, string BeneficiaryName,
    string Basis, string AccrualTrigger, decimal? RatePercent, decimal? FixedAmount, decimal? BasisAmount, decimal? EstimatedAmount,
    IReadOnlyList<string>? RedactedFields = null);

public sealed record CommissionPreviewView(decimal? UnitCost, decimal NetSalePrice, decimal? ProfitBeforeCommission,
    decimal? TotalEstimatedObligation, IReadOnlyList<CommissionPreviewLineView> Lines,
    IReadOnlyList<string>? RedactedFields = null);

public sealed record CommissionLedgerEntryView(Guid Id, Guid AgreementId, Guid BeneficiaryId, string BeneficiaryName,
    Guid? UnitId, Guid? PurchaseId, Guid? PurchaseLineId, Guid? OrderId, string Basis, decimal? BasisAmount,
    decimal? RatePercent, decimal? FixedAmount, decimal Amount, decimal PaidAmount, string EntryType, string Status,
    string SourceEventType, Guid SourceEventId, Guid? ReversedEntryId, string? Note, Guid ActorUserAccountId,
    DateTimeOffset CreatedAtUtc, IReadOnlyList<string>? RedactedFields = null,
    decimal ReversedPaidAmount = 0m, decimal ReversedUnpaidAmount = 0m, decimal RecoveredAmount = 0m, decimal RecoverableAmount = 0m,
    string? PurchaseCode = null, string? ItemCode = null, string? ItemName = null, string? AgreementReference = null);

public sealed record CommissionPayoutRequest(decimal Amount, string? Method, Guid? MoneyAccountId = null,
    DateOnly? OccurredOn = null, string? Reference = null, string? Note = null, string? IdempotencyKey = null);

public sealed record CommissionPayoutView(Guid Id, Guid BeneficiaryId, string BeneficiaryName, decimal Amount, string Method,
    Guid MoneyAccountId, DateOnly OccurredOn, string? Reference, string? Note, Guid ActorUserAccountId, DateTimeOffset CreatedAtUtc);

public sealed record CommissionStatementQuery(Guid? AgreementId = null, Guid? UnitId = null, DateOnly? From = null,
    DateOnly? To = null, string? Status = null,
    int EntriesPage = 1, int EntriesPageSize = 50, int PayoutsPage = 1, int PayoutsPageSize = 50);

public sealed record CommissionAgreementQuery(Guid? BeneficiaryId = null, Guid? PurchaseId = null, Guid? PurchaseLineId = null,
    Guid? UnitId = null, string? Status = null, int Page = 1, int PageSize = 25);

public sealed record CommissionStatementView(CommissionBeneficiaryView Beneficiary, decimal AccruedTotal, decimal PaidTotal,
    decimal ReversedTotal, decimal OutstandingTotal, decimal PendingAfterPayoutReviewTotal,
    IReadOnlyList<CommissionLedgerEntryView> Entries, IReadOnlyList<CommissionPayoutView> Payouts,
    decimal TotalReversedAccrual = 0m, decimal PayableBalance = 0m, decimal PayoutsTotalAmount = 0m,
    int EntriesPage = 1, int EntriesPageSize = 50, int EntriesTotalCount = 0, bool EntriesHasMore = false,
    int PayoutsPage = 1, int PayoutsPageSize = 50, int PayoutsTotalCount = 0, bool PayoutsHasMore = false,
    bool TotalsComplete = true, decimal RecoveredTotal = 0m);

public sealed record CommissionRecoveryRequest(Guid OperationId, Guid MoneyAccountId, decimal Amount, string? Note = null);
public sealed record CommissionRecoveryView(Guid OperationId, Guid EntryId, Guid MoneyAccountId, decimal Amount,
    DateOnly OccurredOn, string? Note, Guid ActorUserAccountId, DateTimeOffset CreatedAtUtc);

/// <summary>Internal receipt-unit data used to accrue FUT-07 purchase commissions using real DB costs even when HTTP responses redact costs.</summary>
public sealed record ReceiptCommissionUnit(Guid UnitId, Guid? PurchaseLineId, decimal AcquisitionCost);

/// <summary>Cross-module snapshot of an inventory unit's ownership and lifecycle status for FUT-07 agreement validation.</summary>
public sealed record UnitCommissionOwnership(Guid UnitId, Guid? ReceiptId, Guid? PurchaseId, Guid? PurchaseLineId, string Status,
    string ItemCode, string Name);
