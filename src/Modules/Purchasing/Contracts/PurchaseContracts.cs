namespace HardwareStore.Modules.Purchasing;

public sealed record PurchaseLineRequest(string? ModelName, string? Condition, int Quantity, decimal UnitCost, decimal Price,
    Guid? CategoryId = null, Guid? ProductId = null, decimal? WithBoardExtra = null, decimal? AloneExtra = null,
    string? SerialNumber = null, decimal? PartnerPercent = null, bool IsHidden = false, string? WarrantyLabel = null,
    bool HasBox = false, string? InternalNote = null, Dictionary<string, string>? Specs = null,
    Guid? PartnerId = null, Guid? BrandId = null, Guid? CopyPhotosFromItemId = null, Guid? Id = null);

/// <summary>Create/update body; <paramref name="RowVersion"/> is required on update only. No date means today.</summary>
public sealed record PurchaseRequest(Guid SellerId, string? Kind, bool KeepAsBuild, string? BuildName, DateOnly? PurchaseDate,
    string? Notes, string? PaymentMethod, decimal PaidAmount, decimal TradeInValue, string? TradeInNote,
    IReadOnlyList<PurchaseLineRequest>? Lines, long? RowVersion = null, bool PayFromCash = true, Guid? MoneyAccountId = null);

/// <summary>One line inside a partial/multi-batch goods receipt request (DEC-12).</summary>
public sealed record PurchaseReceiveLineRequest(Guid PurchaseLineId, int Quantity, IReadOnlyList<string>? SerialNumbers = null);

/// <summary>Optional body for POST /purchases/{id}/receive. When null or Lines is omitted, receives all remaining quantities.</summary>
public sealed record PurchaseReceiveRequest(long? RowVersion = null, string? IdempotencyKey = null, string? Notes = null,
    IReadOnlyList<PurchaseReceiveLineRequest>? Lines = null);

public sealed record PurchaseLineView(Guid Id, int SortOrder, Guid? CategoryId, Guid? ProductId, string ModelName, string Condition,
    int Quantity, decimal? UnitCost, decimal? LineTotal, decimal Price, decimal? WithBoardExtra, decimal? AloneExtra,
    string? SerialNumber, decimal? PartnerPercent, Guid? PartnerId, bool IsHidden, string? WarrantyLabel, bool HasBox, string? InternalNote,
    IReadOnlyDictionary<string, string> Specs, Guid? BrandId, Guid? CopyPhotosFromItemId,
    IReadOnlyList<string>? RedactedFields = null,
    int ReceivedQuantity = 0, int CancelledQuantity = 0, int RemainingQuantity = 0);

public sealed record PurchasePaymentView(Guid Id, string Method, Guid? MoneyAccountId, decimal? Amount, DateOnly OccurredOn,
    DateTimeOffset PaidAtUtc, Guid ActorUserAccountId, bool IsAdvance, string? Reference, string? Note,
    IReadOnlyList<string>? RedactedFields = null);

public sealed record PurchaseReceiptBatchLineView(Guid Id, Guid PurchaseLineId, int Quantity, decimal? UnitCost, decimal? LineTotal,
    IReadOnlyList<string> SerialNumbers, IReadOnlyList<string>? RedactedFields = null);

public sealed record PurchaseReceiptBatchView(Guid Id, int BatchNumber, string? IdempotencyKey, Guid ReceivedByUserAccountId,
    DateTimeOffset ReceivedAtUtc, int TotalQuantity, decimal? BatchTotal, string? Notes,
    IReadOnlyList<PurchaseReceiptBatchLineView> Lines, IReadOnlyList<string>? RedactedFields = null);

public sealed record PurchaseView(Guid Id, string Code, SellerSummary Seller, string Kind, bool KeepAsBuild, string? BuildName,
    string Status, DateOnly PurchaseDate, string? Notes, decimal? Total, string PaymentMethod, decimal? PaidAmount,
    decimal? TradeInValue, string? TradeInNote, decimal? Remaining, DateTimeOffset? ReceivedAtUtc, Guid? AssemblyId,
    Guid CreatedByUserAccountId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, long RowVersion,
    IReadOnlyList<PurchaseLineView> Lines, bool PayFromCash,
    Guid? MoneyAccountId = null, bool IsBillPosted = false, DateTimeOffset? BillPostedAtUtc = null,
    Guid? BillPostedByUserAccountId = null, bool RequiresDisbursementOnReceipt = false,
    IReadOnlyList<PurchasePaymentView>? Payments = null, IReadOnlyList<string>? RedactedFields = null,
    decimal? ReceivedTotal = null, decimal? CancelledTotal = null, decimal? ReturnDeductedAmount = null,
    DateTimeOffset? CancelledRemainingAtUtc = null, Guid? CancelledRemainingByUserAccountId = null,
    IReadOnlyList<PurchaseReceiptBatchView>? ReceiptBatches = null,
    decimal? CreditAppliedAmount = null);

public sealed record ApplySupplierCreditRequest(decimal Amount, long RowVersion, string? IdempotencyKey = null, string? Note = null);

public sealed record SupplierCreditEntryView(Guid Id, Guid SellerId, string EntryType, decimal? Amount,
    Guid? SourceSupplierReturnId, Guid? PurchaseId, string? Reference, string? Note, Guid ActorUserAccountId,
    DateTimeOffset CreatedAtUtc, IReadOnlyList<string>? RedactedFields = null);

public sealed record SupplierCreditLedgerView(Guid SellerId, decimal? AvailableCredit, decimal? IssuedTotal,
    decimal? UsedTotal, decimal? ReversedTotal, IReadOnlyList<SupplierCreditEntryView> Entries,
    IReadOnlyList<string>? RedactedFields = null,
    int Page = 1, int PageSize = 50, int TotalEntries = 0);

public sealed record PurchaseListItem(Guid Id, string Code, SellerSummary Seller, string Kind, string Status, DateOnly PurchaseDate,
    decimal? Total, decimal? Remaining, int LineCount, DateTimeOffset CreatedAtUtc,
    bool IsBillPosted = false, IReadOnlyList<string>? RedactedFields = null,
    decimal? ReceivedTotal = null);

public sealed record PurchaseQuery(string? Status = null, string? Search = null, int Page = 1, int PageSize = 25, bool OwedOnly = false);

/// <summary>What the shop still owes sellers: the received/partially-received purchases that are not fully paid, and the amount left on them.</summary>
public sealed record PurchaseOwedSummary(int OpenCount, decimal OwedTotal);
