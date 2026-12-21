namespace HardwareStore.Modules.Retail;

/// <summary>Approved beneficiary kinds for FUT-07 direct item commissions (never creates a login account or role).</summary>
public static class CommissionBeneficiaryKind
{
    public const string Employee = "Employee";
    public const string Broker = "Broker";
}

/// <summary>
/// ONLY the four owner-approved FUT-07 direct item commission bases.
/// PurchaseFixedAmount and SaleProfitPercent are explicitly NOT approved.
/// </summary>
public static class CommissionBasis
{
    public const string PurchaseNetPercent = "PurchaseNetPercent";
    public const string PurchaseProfitPercent = "PurchaseProfitPercent";
    public const string SaleFixedAmount = "SaleFixedAmount";
    public const string SaleNetPercent = "SaleNetPercent";
}

/// <summary>When a direct item commission agreement becomes eligible to accrue.</summary>
public static class CommissionAccrualTrigger
{
    public const string OnUnitReceipt = "OnUnitReceipt";
    public const string OnOrderCompletedAndPaid = "OnOrderCompletedAndPaid";
}

public static class CommissionAgreementStatus
{
    public const string Active = "Active";
    public const string Cancelled = "Cancelled";
}

public static class CommissionEntryType
{
    public const string Accrual = "Accrual";
    public const string Reversal = "Reversal";
}

public static class CommissionEntryStatus
{
    public const string Accrued = "Accrued";
    public const string Paid = "Paid";
    public const string Reversed = "Reversed";
    public const string ReversedAfterPayoutReview = "ReversedAfterPayoutReview";
}

public static class CommissionSourceEventType
{
    public const string PurchaseReceipt = "PurchaseReceipt";
    public const string SupplierReturn = "SupplierReturn";
    public const string OrderCompleted = "OrderCompleted";
    public const string CustomerReturn = "CustomerReturn";
}

/// <summary>Pure Domain rules and decimal calculations for FUT-07 direct item commissions (zero I/O).</summary>
public static class CommissionRules
{
    public const int MaxNameLength = 160;
    public const int MaxPhoneLength = 32;
    public const int MaxNotesLength = 500;
    public const int MaxReferenceLength = 120;
    public const int MaxIdempotencyKeyLength = 128;

    public static string FormatAgreementReference(Guid agreementId) =>
        $"CA-{agreementId.ToString("N")[..8].ToUpperInvariant()}";

    public static string ValidateAgreementStatus(string? status)
    {
        var trimmed = status?.Trim();
        if (string.Equals(trimmed, CommissionAgreementStatus.Active, StringComparison.OrdinalIgnoreCase))
            return CommissionAgreementStatus.Active;
        if (string.Equals(trimmed, CommissionAgreementStatus.Cancelled, StringComparison.OrdinalIgnoreCase))
            return CommissionAgreementStatus.Cancelled;
        throw new RetailException(400, "Agreement status must be Active or Cancelled.");
    }

    public static string ValidateEntryStatus(string? status)
    {
        var trimmed = status?.Trim();
        if (string.Equals(trimmed, CommissionEntryStatus.Accrued, StringComparison.OrdinalIgnoreCase))
            return CommissionEntryStatus.Accrued;
        if (string.Equals(trimmed, CommissionEntryStatus.Paid, StringComparison.OrdinalIgnoreCase))
            return CommissionEntryStatus.Paid;
        if (string.Equals(trimmed, CommissionEntryStatus.Reversed, StringComparison.OrdinalIgnoreCase))
            return CommissionEntryStatus.Reversed;
        if (string.Equals(trimmed, CommissionEntryStatus.ReversedAfterPayoutReview, StringComparison.OrdinalIgnoreCase))
            return CommissionEntryStatus.ReversedAfterPayoutReview;
        throw new RetailException(400, "Commission entry status must be Accrued, Paid, Reversed, or ReversedAfterPayoutReview.");
    }

    public static string ValidateBeneficiaryKind(string? kind)
    {
        var trimmed = kind?.Trim();
        return trimmed is CommissionBeneficiaryKind.Employee or CommissionBeneficiaryKind.Broker
            ? trimmed
            : throw new RetailException(400, "Commission beneficiary kind must be Employee or Broker.");
    }

    public static (string Kind, string Name, string? Phone, string? Notes) ValidateBeneficiary(
        string? kind, string? name, string? phone, string? notes)
    {
        var validKind = ValidateBeneficiaryKind(kind);
        var trimmedName = name?.Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
            throw new RetailException(400, "Beneficiary name is required.");
        if (trimmedName.Length > MaxNameLength)
            throw new RetailException(400, $"Beneficiary name is too long (at most {MaxNameLength} characters).");
        var cleanPhone = OrderRules.Optional(phone, MaxPhoneLength, "Phone");
        var cleanNotes = OrderRules.Optional(notes, MaxNotesLength, "Notes");
        return (validKind, trimmedName, cleanPhone, cleanNotes);
    }

    public static (string Basis, decimal? RatePercent, decimal? FixedAmount) ValidateBasisAndTerms(
        string? basis, decimal? ratePercent, decimal? fixedAmount)
    {
        var trimmed = basis?.Trim();
        if (trimmed is not (CommissionBasis.PurchaseNetPercent or CommissionBasis.PurchaseProfitPercent
            or CommissionBasis.SaleFixedAmount or CommissionBasis.SaleNetPercent))
        {
            throw new RetailException(400,
                "Commission basis must be PurchaseNetPercent, PurchaseProfitPercent, SaleFixedAmount, or SaleNetPercent.");
        }

        if (trimmed == CommissionBasis.SaleFixedAmount)
        {
            if (ratePercent is not null)
                throw new RetailException(400, "Fixed sale commission cannot include a percentage rate.");
            if (fixedAmount is not decimal fixedVal)
                throw new RetailException(400, "A positive fixed commission amount is required.");
            var roundedFixed = decimal.Round(fixedVal, 2);
            if (roundedFixed <= 0m)
                throw new RetailException(400, "A positive fixed commission amount is required.");
            return (trimmed, null, roundedFixed);
        }

        if (fixedAmount is not null)
            throw new RetailException(400, "Percentage commission cannot include a fixed amount.");
        if (ratePercent is not decimal rateVal)
            throw new RetailException(400, "Commission percentage rate must be greater than 0 and at most 100.");
        var roundedRate = decimal.Round(rateVal, 2);
        if (roundedRate <= 0m || roundedRate > 100m)
            throw new RetailException(400, "Commission percentage rate must be greater than 0 and at most 100.");
        return (trimmed, roundedRate, null);
    }

    public static string AccrualTriggerFor(string basis) => basis switch
    {
        CommissionBasis.PurchaseNetPercent => CommissionAccrualTrigger.OnUnitReceipt,
        CommissionBasis.PurchaseProfitPercent or CommissionBasis.SaleFixedAmount or CommissionBasis.SaleNetPercent
            => CommissionAccrualTrigger.OnOrderCompletedAndPaid,
        _ => throw new RetailException(400,
            "Commission basis must be PurchaseNetPercent, PurchaseProfitPercent, SaleFixedAmount, or SaleNetPercent.")
    };

    /// <summary>True when exposing this basis's base amount or rate would reveal unit acquisition cost or profit.</summary>
    public static bool ExposesCostOrProfit(string basis) =>
        basis is CommissionBasis.PurchaseNetPercent or CommissionBasis.PurchaseProfitPercent;

    /// <summary>Net unit sale price after allocated discount (never discounts twice; clamped at 0).</summary>
    public static decimal UnitNetSale(decimal grossSalePrice, decimal allocatedDiscount) =>
        decimal.Round(Math.Max(0m, decimal.Round(grossSalePrice, 2) - Math.Max(0m, decimal.Round(allocatedDiscount, 2))), 2);

    /// <summary>Unit profit before commissions = net sale price minus actual acquisition cost minus direct expenses.</summary>
    public static decimal UnitProfitBeforeCommission(decimal grossSalePrice, decimal allocatedDiscount,
        decimal acquisitionCost, decimal directExpenses)
    {
        var netSale = UnitNetSale(grossSalePrice, allocatedDiscount);
        var cost = decimal.Round(acquisitionCost, 2);
        var direct = Math.Max(0m, decimal.Round(directExpenses, 2));
        return decimal.Round(netSale - cost - direct, 2);
    }

    public static decimal CalculatePurchaseNet(decimal netPurchaseCost, decimal ratePercent) =>
        decimal.Round(Math.Max(0m, decimal.Round(netPurchaseCost, 2)) * decimal.Round(ratePercent, 2) / 100m, 2);

    /// <summary>Zero or negative profit ALWAYS yields 0 commission for PurchaseProfitPercent.</summary>
    public static decimal CalculatePurchaseProfit(decimal profitBeforeCommission, decimal ratePercent)
    {
        var roundedProfit = decimal.Round(profitBeforeCommission, 2);
        if (roundedProfit <= 0m) return 0m;
        return decimal.Round(roundedProfit * decimal.Round(ratePercent, 2) / 100m, 2);
    }

    public static decimal CalculateSaleNet(decimal unitNetSale, decimal ratePercent) =>
        decimal.Round(Math.Max(0m, decimal.Round(unitNetSale, 2)) * decimal.Round(ratePercent, 2) / 100m, 2);

    public static decimal CalculateSaleFixed(decimal fixedAmount) =>
        decimal.Round(Math.Max(0m, fixedAmount), 2);

    /// <summary>
    /// Evaluates whether an active <see cref="CommissionBasis.SaleFixedAmount"/> agreement may accrue for one concrete unit
    /// on a completed+paid order (P05-FIN-03 / FUT-07):
    /// - Never accrues if the unit has a non-rejected customer return (PendingInspection or Inspected) on this order
    ///   (rejected returns keep eligibility).
    /// - Never accrues twice for the same (Agreement, Unit) pair across orders (no automatic renewal after prior accrual/return).
    /// - Never reuses a purchase-line-level agreement or pre-return unit agreement when reselling a customer-returned unit;
    ///   resale requires a new explicit unit-level agreement created after the return.
    /// </summary>
    public static bool IsSaleFixedAgreementEligibleForUnit(
        Guid? agreementUnitId,
        Guid? agreementPurchaseLineId,
        DateTimeOffset agreementCreatedAtUtc,
        Guid unitId,
        Guid? unitPurchaseLineId,
        bool hasBlockingReturnOnCurrentOrder,
        bool hasPriorSaleAccrualForPair,
        DateTimeOffset? latestPriorInspectedReturnAtUtc)
    {
        var matchesTarget = (agreementUnitId is Guid auid && auid == unitId)
            || (agreementUnitId is null && agreementPurchaseLineId is Guid aplid && aplid == unitPurchaseLineId);
        if (!matchesTarget) return false;
        if (hasBlockingReturnOnCurrentOrder) return false;
        if (hasPriorSaleAccrualForPair) return false;

        if (latestPriorInspectedReturnAtUtc is DateTimeOffset priorReturnAtUtc)
        {
            // Line-level agreements belong to the original purchase line and never auto-apply to a returned unit on resale.
            if (agreementUnitId is null) return false;
            // Unit-level agreements created before the prior return (e.g., pre-repair-02 rows not yet auto-closed) never auto-renew.
            if (agreementCreatedAtUtc < priorReturnAtUtc) return false;
        }

        return true;
    }

    public static (decimal BasisAmount, decimal CommissionAmount) CalculateForBasis(string basis, decimal? ratePercent, decimal? fixedAmount,
        decimal acquisitionCost, decimal grossSalePrice, decimal allocatedDiscount, decimal directExpenses)
    {
        switch (basis)
        {
            case CommissionBasis.PurchaseNetPercent:
                var cost = decimal.Round(Math.Max(0m, acquisitionCost), 2);
                return (cost, CalculatePurchaseNet(cost, ratePercent ?? 0m));

            case CommissionBasis.PurchaseProfitPercent:
                var profit = UnitProfitBeforeCommission(grossSalePrice, allocatedDiscount, acquisitionCost, directExpenses);
                return (profit, CalculatePurchaseProfit(profit, ratePercent ?? 0m));

            case CommissionBasis.SaleNetPercent:
                var netSale = UnitNetSale(grossSalePrice, allocatedDiscount);
                return (netSale, CalculateSaleNet(netSale, ratePercent ?? 0m));

            case CommissionBasis.SaleFixedAmount:
                var netSaleForFixed = UnitNetSale(grossSalePrice, allocatedDiscount);
                return (netSaleForFixed, CalculateSaleFixed(fixedAmount ?? 0m));

            default:
                throw new RetailException(400,
                    "Commission basis must be PurchaseNetPercent, PurchaseProfitPercent, SaleFixedAmount, or SaleNetPercent.");
        }
    }
}
