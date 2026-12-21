namespace HardwareStore.Modules.Retail;

/// <summary>Stored outcome classifications for DEC-14 partner financing settlements when a financed unit is returned to its supplier.</summary>
public static class PartnerReturnSettlementOutcome
{
    /// <summary>Supplier issued a CreditNote (not cash collection); financing reversed on returned unit, payout awaits credit realization &amp; owner timing rule.</summary>
    public const string PendingCreditRealization = "PendingCreditRealization";

    /// <summary>Supplier refunded or deducted at least the unit cost; financing reversed, capital payout timing awaits owner decision.</summary>
    public const string FinancingReversedPendingPayoutTiming = "FinancingReversedPendingPayoutTiming";

    /// <summary>Supplier refunded less than unit cost and partner has no loss-sharing agreement; zero partner debt created.</summary>
    public const string LossWithoutAgreementNoPartnerDebt = "LossWithoutAgreementNoPartnerDebt";

    /// <summary>Supplier refunded less than unit cost and partner has LossSharingEnabled; loss-split posting held for owner decision (no invented formula).</summary>
    public const string LossPendingOwnerSplitDecision = "LossPendingOwnerSplitDecision";
}

/// <summary>
/// Append-only DEC-14 audit &amp; settlement record capturing what happened to a partner-financed unit returned to its supplier.
/// Never deletes partner/unit history, never double-reverses a prior customer-return profit reversal, never treats CreditNote as cash,
/// and never creates partner debt without an approved loss-sharing rule.
/// </summary>
public sealed class PartnerReturnSettlement
{
    public Guid Id { get; set; }
    public Guid SupplierReturnId { get; set; }
    public Guid PartnerId { get; set; }
    public Guid UnitId { get; set; }
    public decimal AcquisitionCost { get; set; }
    public decimal RecoveredAmount { get; set; }
    public decimal VarianceAmount { get; set; }
    public required string SettlementType { get; set; }
    public bool CashCollected { get; set; }
    public bool LossSharingEnabled { get; set; }
    public decimal PartnerDebtCreated { get; set; }
    public bool PriorSaleEarningReversed { get; set; }
    public required string OutcomeStatus { get; set; }
    public bool RequiresOwnerDecision { get; set; }
    public string? Note { get; set; }
    public Guid ActorUserAccountId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}

/// <summary>Pure DEC-14 evaluation rules for returning a partner-financed unit to its supplier.</summary>
public static class PartnerReturnSettlementRules
{
    public sealed record Evaluation(
        decimal AcquisitionCost,
        decimal RecoveredAmount,
        decimal VarianceAmount,
        bool CashCollected,
        decimal PartnerDebtCreated,
        string OutcomeStatus,
        bool RequiresOwnerDecision,
        string Note);

    public static Evaluation Evaluate(decimal acquisitionCost, decimal recoveredAmount, string settlementType,
        bool lossSharingEnabled, bool priorSaleEarningReversed)
    {
        var cost = decimal.Round(acquisitionCost, 2);
        var recovered = decimal.Round(recoveredAmount, 2);
        var variance = decimal.Round(recovered - cost, 2);
        var cashCollected = string.Equals(settlementType, SupplierReturnSettlement.RefundToAccount, StringComparison.Ordinal) && recovered > 0;
        var priorNote = priorSaleEarningReversed ? " Prior sale profit reversal preserved without duplication." : string.Empty;

        if (string.Equals(settlementType, SupplierReturnSettlement.CreditNote, StringComparison.Ordinal))
        {
            return new Evaluation(cost, recovered, variance, CashCollected: false, PartnerDebtCreated: 0m,
                PartnerReturnSettlementOutcome.PendingCreditRealization, RequiresOwnerDecision: true,
                $"Supplier credit note recorded (not cash collection); partner payout awaits realization and owner timing rule.{priorNote}");
        }

        if (variance >= 0m)
        {
            return new Evaluation(cost, recovered, variance, cashCollected, PartnerDebtCreated: 0m,
                PartnerReturnSettlementOutcome.FinancingReversedPendingPayoutTiming, RequiresOwnerDecision: true,
                $"Unit financing reversed with full cost recovery; capital payout timing held for owner decision.{priorNote}");
        }

        if (!lossSharingEnabled)
        {
            return new Evaluation(cost, recovered, variance, cashCollected, PartnerDebtCreated: 0m,
                PartnerReturnSettlementOutcome.LossWithoutAgreementNoPartnerDebt, RequiresOwnerDecision: true,
                $"Supplier recovery below cost without loss-sharing agreement; no partner debt created, recovered portion payout timing held for owner.{priorNote}");
        }

        return new Evaluation(cost, recovered, variance, cashCollected, PartnerDebtCreated: 0m,
            PartnerReturnSettlementOutcome.LossPendingOwnerSplitDecision, RequiresOwnerDecision: true,
            $"Supplier recovery below cost with loss sharing enabled; held for owner approval of loss-split formula and payout timing before posting debt.{priorNote}");
    }
}
