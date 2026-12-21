using HardwareStore.Modules.Retail;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>Phase 03 Batch 4 — Pure Domain unit tests for FUT-07 CommissionRules and DEC-14 PartnerReturnSettlementRules.</summary>
public sealed class CommissionRulesTests
{
    [Fact]
    public void Owner_numerical_example_matches_all_four_approved_commission_bases()
    {
        // Owner example (docs/09-purchasing-commissions.md):
        // Buy 8,000, Sell 10,500, Discount 500, Direct expense 300 -> Net sale 10,000, Profit before commission 1,700.
        var netSale = CommissionRules.UnitNetSale(10_500m, 500m);
        var profit = CommissionRules.UnitProfitBeforeCommission(10_500m, 500m, 8_000m, 300m);
        Assert.Equal(10_000m, netSale);
        Assert.Equal(1_700m, profit);

        var (buyBasis, buyComm) = CommissionRules.CalculateForBasis(
            CommissionBasis.PurchaseNetPercent, 2m, null, 8_000m, 10_500m, 500m, 300m);
        Assert.Equal(8_000m, buyBasis);
        Assert.Equal(160m, buyComm);

        var (profitBasis, profitComm) = CommissionRules.CalculateForBasis(
            CommissionBasis.PurchaseProfitPercent, 10m, null, 8_000m, 10_500m, 500m, 300m);
        Assert.Equal(1_700m, profitBasis);
        Assert.Equal(170m, profitComm);

        var (saleNetBasis, saleNetComm) = CommissionRules.CalculateForBasis(
            CommissionBasis.SaleNetPercent, 1m, null, 8_000m, 10_500m, 500m, 300m);
        Assert.Equal(10_000m, saleNetBasis);
        Assert.Equal(100m, saleNetComm);

        var (saleFixedBasis, saleFixedComm) = CommissionRules.CalculateForBasis(
            CommissionBasis.SaleFixedAmount, null, 75m, 8_000m, 10_500m, 500m, 300m);
        Assert.Equal(10_000m, saleFixedBasis);
        Assert.Equal(75m, saleFixedComm);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(-2500.50)]
    public void Zero_or_negative_profit_always_produces_zero_purchase_profit_commission(decimal profit)
    {
        Assert.Equal(0m, CommissionRules.CalculatePurchaseProfit(profit, 10m));
    }

    [Theory]
    [InlineData("PurchaseFixedAmount")]
    [InlineData("SaleProfitPercent")]
    [InlineData("UnknownBasis")]
    [InlineData("")]
    public void Unapproved_commission_bases_are_rejected(string badBasis)
    {
        var ex = Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(badBasis, 5m, null));
        Assert.Equal(400, ex.StatusCode);
    }

    [Fact]
    public void Fixed_and_percentage_terms_cannot_be_mixed_or_non_positive()
    {
        Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(CommissionBasis.SaleFixedAmount, 5m, 75m));
        Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(CommissionBasis.SaleFixedAmount, null, 0m));
        Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(CommissionBasis.PurchaseNetPercent, 2m, 50m));
        Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(CommissionBasis.PurchaseNetPercent, 0m, null));
        Assert.Throws<RetailException>(() => CommissionRules.ValidateBasisAndTerms(CommissionBasis.PurchaseNetPercent, 101m, null));
    }

    [Fact]
    public void Partner_return_settlement_rules_never_treat_credit_note_as_cash_and_never_invent_debt()
    {
        var creditNote = PartnerReturnSettlementRules.Evaluate(5_000m, 5_000m, SupplierReturnSettlement.CreditNote, true, false);
        Assert.False(creditNote.CashCollected);
        Assert.Equal(0m, creditNote.PartnerDebtCreated);
        Assert.Equal(PartnerReturnSettlementOutcome.PendingCreditRealization, creditNote.OutcomeStatus);

        var lossNoAgreement = PartnerReturnSettlementRules.Evaluate(5_000m, 3_500m, SupplierReturnSettlement.RefundToAccount, false, false);
        Assert.True(lossNoAgreement.CashCollected);
        Assert.Equal(-1_500m, lossNoAgreement.VarianceAmount);
        Assert.Equal(0m, lossNoAgreement.PartnerDebtCreated);
        Assert.Equal(PartnerReturnSettlementOutcome.LossWithoutAgreementNoPartnerDebt, lossNoAgreement.OutcomeStatus);

        var lossWithAgreement = PartnerReturnSettlementRules.Evaluate(5_000m, 3_500m, SupplierReturnSettlement.RefundToAccount, true, true);
        Assert.True(lossWithAgreement.CashCollected);
        Assert.Equal(-1_500m, lossWithAgreement.VarianceAmount);
        Assert.Equal(0m, lossWithAgreement.PartnerDebtCreated);
        Assert.True(lossWithAgreement.RequiresOwnerDecision);
        Assert.Equal(PartnerReturnSettlementOutcome.LossPendingOwnerSplitDecision, lossWithAgreement.OutcomeStatus);
    }

    [Fact]
    public void Sale_fixed_eligibility_blocks_same_order_returns_prior_accruals_and_pre_return_agreements_while_allowing_new_explicit_and_other_units()
    {
        var u1 = Guid.CreateVersion7();
        var u2 = Guid.CreateVersion7();
        var lineId = Guid.CreateVersion7();
        var t0 = new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero);
        var tReturn = t0.AddHours(1);
        var tAfterReturn = t0.AddHours(2);

        // Eligible fresh unit-level and line-level agreements
        Assert.True(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, t0, u1, lineId, false, false, null));
        Assert.True(CommissionRules.IsSaleFixedAgreementEligibleForUnit(null, lineId, t0, u1, lineId, false, false, null));
        // Wrong unit/line target
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u2, lineId, t0, u1, lineId, false, false, null));
        // Blocking return (Inspected or PendingInspection) on current order -> blocked (P05-REVERIFY-01)
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, t0, u1, lineId, true, false, null));
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(null, lineId, t0, u1, lineId, true, false, null));
        // Prior OrderCompleted accrual for same (Agreement, Unit) on another order -> blocked (P05-REVERIFY-02)
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, t0, u1, lineId, false, true, null));
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(null, lineId, t0, u1, lineId, false, true, null));
        // Prior inspected return on another order (even with 0 prior accruals):
        // - Line-level agreement NEVER auto-applies to returned unit u1, but STILL applies to untouched u2
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(null, lineId, t0, u1, lineId, false, false, tReturn));
        Assert.True(CommissionRules.IsSaleFixedAgreementEligibleForUnit(null, lineId, t0, u2, lineId, false, false, null));
        // - Legacy pre-return unit agreement (CreatedAtUtc < priorReturnAtUtc) is blocked
        Assert.False(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, t0, u1, lineId, false, false, tReturn));
        // - New explicit unit-level agreement created at or after the return (including frozen clock) IS eligible
        Assert.True(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, tReturn, u1, lineId, false, false, tReturn));
        Assert.True(CommissionRules.IsSaleFixedAgreementEligibleForUnit(u1, lineId, tAfterReturn, u1, lineId, false, false, tReturn));
    }
}
