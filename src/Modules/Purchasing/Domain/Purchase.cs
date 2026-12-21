namespace HardwareStore.Modules.Purchasing;

/// <summary>One buying event from a seller: its lines, receipt batches, payment ledger, what is owed, and how the seller is paid.</summary>
public sealed class Purchase
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public Guid SellerId { get; set; }
    public Seller Seller { get; set; } = null!;
    public required string Kind { get; set; }
    public bool KeepAsBuild { get; set; }
    public string? BuildName { get; set; }
    public string Status { get; set; } = PurchaseStatus.Draft;
    public DateOnly PurchaseDate { get; set; }
    public string? Notes { get; set; }
    public decimal Total { get; set; }
    public decimal ReceivedTotal { get; set; }
    public decimal ReturnDeductedAmount { get; set; }
    public decimal CreditAppliedAmount { get; set; }
    public required string PaymentMethod { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal TradeInValue { get; set; }
    public string? TradeInNote { get; set; }
    public bool PayFromCash { get; set; } = true;
    public Guid? MoneyAccountId { get; set; }
    public decimal Remaining { get; set; }
    public DateTimeOffset? ReceivedAtUtc { get; set; }
    public DateTimeOffset? CancelledRemainingAtUtc { get; set; }
    public Guid? CancelledRemainingByUserAccountId { get; set; }
    public bool IsBillPosted { get; set; }
    public DateTimeOffset? BillPostedAtUtc { get; set; }
    public Guid? BillPostedByUserAccountId { get; set; }
    public Guid? AssemblyId { get; set; }
    public Guid CreatedByUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
    public List<PurchaseLine> Lines { get; set; } = [];
    public List<PurchasePayment> Payments { get; set; } = [];
    public List<PurchaseReceiptBatch> ReceiptBatches { get; set; } = [];

    /// <summary>True when receiving the first batch of this purchase will disburse cash from a store money account.</summary>
    public bool RequiresDisbursementOnReceipt =>
        ReceiptBatches.Count == 0 && PayFromCash && PaidAmount > 0 && PurchaseRules.MoneyMethodOf(PaymentMethod) is not null;

    /// <summary>Total value of cancelled remainder across lines.</summary>
    public decimal CancelledTotal => decimal.Round(Lines.Sum(l => l.CancelledQuantity * l.UnitCost), 2);

    /// <summary>Replaces the editable header fields without touching the <see cref="Lines"/> collection.</summary>
    public void ApplyHeader(Guid sellerId, CheckedPurchase checkedPurchase, DateTimeOffset now)
    {
        SellerId = sellerId;
        Kind = checkedPurchase.Kind;
        KeepAsBuild = checkedPurchase.KeepAsBuild;
        BuildName = checkedPurchase.BuildName;
        PurchaseDate = checkedPurchase.PurchaseDate;
        Notes = checkedPurchase.Notes;
        Total = checkedPurchase.Total;
        ReceivedTotal = 0m;
        ReturnDeductedAmount = 0m;
        CreditAppliedAmount = 0m;
        PaymentMethod = checkedPurchase.Payment.Method;
        PaidAmount = checkedPurchase.Payment.PaidAmount;
        TradeInValue = checkedPurchase.Payment.TradeInValue;
        TradeInNote = checkedPurchase.Payment.TradeInNote;
        PayFromCash = checkedPurchase.Payment.PayFromCash;
        MoneyAccountId = checkedPurchase.Payment.MoneyAccountId;
        Remaining = checkedPurchase.Remaining;
        UpdatedAtUtc = now;
    }

    /// <summary>Replaces the editable content with an already checked request (used for new drafts).</summary>
    public void Revise(Guid sellerId, CheckedPurchase checkedPurchase, DateTimeOffset now)
    {
        ApplyHeader(sellerId, checkedPurchase, now);
        Lines.Clear();
        foreach (var line in checkedPurchase.Lines)
        {
            line.PurchaseId = Id;
            Lines.Add(line);
        }
    }

    /// <summary>Recomputes ReceivedTotal and Remaining from line received quantities and recorded settlements.</summary>
    public void RecalculateReceivedFinancials()
    {
        ReceivedTotal = decimal.Round(Lines.Sum(l => l.ReceivedQuantity * l.UnitCost), 2);
        if (PurchaseStatus.IsReceivedOrPartial(Status))
            Remaining = decimal.Round(Math.Max(0m, ReceivedTotal - PaidAmount - TradeInValue - ReturnDeductedAmount - CreditAppliedAmount), 2);
        else
            Remaining = decimal.Round(Math.Max(0m, Total - PaidAmount - TradeInValue - ReturnDeductedAmount - CreditAppliedAmount), 2);
    }

    /// <summary>Financially posts/approves a received or partially received purchase bill (idempotent if already posted).</summary>
    public bool PostBill(Guid actorId, DateTimeOffset now)
    {
        if (!PurchaseStatus.IsReceivedOrPartial(Status))
            throw new PurchasingException(409, "Only a received purchase bill can be posted.");
        if (IsBillPosted) return false;
        IsBillPosted = true;
        BillPostedAtUtc = now;
        BillPostedByUserAccountId = actorId;
        UpdatedAtUtc = now;
        return true;
    }

    /// <summary>A later payment to the seller of a received or partially received purchase, never more than what is still owed.</summary>
    public void AddPayment(decimal amount, DateTimeOffset now)
    {
        if (!PurchaseStatus.IsReceivedOrPartial(Status))
            throw new PurchasingException(409, $"Purchase {Code} is {Status}; only a received purchase takes payments.");
        amount = decimal.Round(amount, 2);
        if (amount <= 0) throw new PurchasingException(400, "The payment must be more than zero.");
        if (amount > Remaining) throw new PurchasingException(400, "The payment is more than what is still owed to the seller.");
        PaidAmount = decimal.Round(PaidAmount + amount, 2);
        Remaining = decimal.Round(Remaining - amount, 2);
        UpdatedAtUtc = now;
    }

    /// <summary>Reduces what is still owed to the seller when a received item is returned to them.</summary>
    public void ApplyReturnDeduction(decimal amount, DateTimeOffset now)
    {
        if (!PurchaseStatus.IsReceivedOrPartial(Status))
            throw new PurchasingException(409, $"Purchase {Code} is {Status}; only a received purchase can be deducted.");
        amount = decimal.Round(amount, 2);
        if (amount <= 0) throw new PurchasingException(400, "The deduction must be more than zero.");
        if (amount > Remaining)
            throw new PurchasingException(409, "The deduction exceeds what is still owed on this purchase.");
        ReturnDeductedAmount = decimal.Round(ReturnDeductedAmount + amount, 2);
        Remaining = decimal.Round(Remaining - amount, 2);
        UpdatedAtUtc = now;
    }

    /// <summary>Explicitly applies supplier credit balance against what is owed on this purchase (no cash movement).</summary>
    public void ApplySupplierCredit(decimal amount, DateTimeOffset now)
    {
        if (!PurchaseStatus.IsReceivedOrPartial(Status))
            throw new PurchasingException(409, "Only a received purchase can apply supplier credit.");
        amount = decimal.Round(amount, 2);
        if (amount <= 0) throw new PurchasingException(400, "The credit amount must be greater than zero.");
        if (amount > Remaining) throw new PurchasingException(400, "The credit amount exceeds what is still owed on this purchase.");
        CreditAppliedAmount = decimal.Round(CreditAppliedAmount + amount, 2);
        Remaining = decimal.Round(Remaining - amount, 2);
        UpdatedAtUtc = now;
    }

    /// <summary>
    /// Cancels all unreceived quantities on a partially received purchase while keeping earlier received batches,
    /// units, serials, and payments intact. Refuses if paid/trade-in/deductions/credit exceed ReceivedTotal (no invented excess-deposit rule).
    /// </summary>
    public void CancelRemaining(Guid actorId, DateTimeOffset now)
    {
        if (Status != PurchaseStatus.PartiallyReceived)
            throw new PurchasingException(409, "Only a partially received purchase can cancel its remaining quantities.");
        var settled = decimal.Round(PaidAmount + TradeInValue + ReturnDeductedAmount + CreditAppliedAmount, 2);
        if (settled > ReceivedTotal)
        {
            throw new PurchasingException(409,
                "Cannot cancel remaining quantities because amount paid or traded in exceeds the received total.",
                new Dictionary<string, object?> { ["code"] = "EXCESS_SETTLEMENT_ON_CANCEL_REMAINING" });
        }
        foreach (var line in Lines)
        {
            var open = line.RemainingQuantity;
            if (open > 0) line.CancelledQuantity += open;
        }
        Status = PurchaseStatus.Received;
        CancelledRemainingAtUtc = now;
        CancelledRemainingByUserAccountId = actorId;
        RecalculateReceivedFinancials();
        UpdatedAtUtc = now;
    }

    /// <summary>Only a draft can be edited or cancelled as a whole; once any batch is received, history cannot be erased.</summary>
    public void EnsureDraft()
    {
        if (Status != PurchaseStatus.Draft)
            throw new PurchasingException(409, $"Purchase {Code} is {Status} and can no longer be changed.");
    }
}

public sealed class PurchaseLine
{
    public Guid Id { get; set; }
    public Guid PurchaseId { get; set; }
    public int SortOrder { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? ProductId { get; set; }
    public required string ModelName { get; set; }
    public required string Condition { get; set; }
    public int Quantity { get; set; }
    public int ReceivedQuantity { get; set; }
    public int CancelledQuantity { get; set; }
    public int RemainingQuantity => Quantity - ReceivedQuantity - CancelledQuantity;
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }
    public decimal Price { get; set; }
    public decimal? WithBoardExtra { get; set; }
    public decimal? AloneExtra { get; set; }
    public string? SerialNumber { get; set; }
    public decimal? PartnerPercent { get; set; }
    /// <summary>The partner financing these pieces (a Retail partner id; no foreign key across modules).</summary>
    public Guid? PartnerId { get; set; }
    public bool IsHidden { get; set; }
    public string? WarrantyLabel { get; set; }
    public bool HasBox { get; set; }
    public string? InternalNote { get; set; }
    public Dictionary<string, string> Specs { get; set; } = [];
    /// <summary>The Catalog brand (no foreign key across modules).</summary>
    public Guid? BrandId { get; set; }
    /// <summary>
    /// "نسخ من منتج موجود": the Retail stock item whose photos every item of this line gets a copy of when it is received.
    /// The other copied facts (model, category, brand, specs) are already in the line's own fields.
    /// </summary>
    public Guid? CopyPhotosFromItemId { get; set; }
}

/// <summary>Append-only ledger of payments made against a purchase (advance on receipt or later disbursements).</summary>
public sealed class PurchasePayment
{
    public Guid Id { get; set; }
    public Guid PurchaseId { get; set; }
    public Guid SellerId { get; set; }
    public required string Method { get; set; }
    public Guid? MoneyAccountId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly OccurredOn { get; set; }
    public DateTimeOffset PaidAtUtc { get; set; }
    public Guid ActorUserAccountId { get; set; }
    public bool IsAdvance { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? Reference { get; set; }
    public string? Note { get; set; }
}

/// <summary>One goods-receiving batch (DEC-12) against a purchase order, sharing its Id with Retail.PurchaseReceipt.</summary>
public sealed class PurchaseReceiptBatch
{
    public Guid Id { get; set; }
    public Guid PurchaseId { get; set; }
    public int BatchNumber { get; set; }
    public string? IdempotencyKey { get; set; }
    public Guid ReceivedByUserAccountId { get; set; }
    public DateTimeOffset ReceivedAtUtc { get; set; }
    public int TotalQuantity { get; set; }
    public decimal BatchTotal { get; set; }
    public string? Notes { get; set; }
    public List<PurchaseReceiptBatchLine> Lines { get; set; } = [];
}

/// <summary>Per-line quantity and serial numbers received inside one <see cref="PurchaseReceiptBatch"/>.</summary>
public sealed class PurchaseReceiptBatchLine
{
    public Guid Id { get; set; }
    public Guid BatchId { get; set; }
    public Guid PurchaseLineId { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }
    public List<string> SerialNumbers { get; set; } = [];
}
