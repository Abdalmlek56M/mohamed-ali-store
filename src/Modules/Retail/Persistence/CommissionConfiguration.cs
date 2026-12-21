using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HardwareStore.Modules.Retail;

internal sealed class PartnerReturnSettlementConfiguration : IEntityTypeConfiguration<PartnerReturnSettlement>
{
    public void Configure(EntityTypeBuilder<PartnerReturnSettlement> e)
    {
        e.ToTable("partner_return_settlements", t =>
        {
            t.HasCheckConstraint("ck_partner_return_settlements_amounts",
                "acquisition_cost >= 0 AND recovered_amount >= 0 AND partner_debt_created >= 0");
            t.HasCheckConstraint("ck_partner_return_settlements_outcome",
                "outcome_status IN ('PendingCreditRealization','FinancingReversedPendingPayoutTiming','LossWithoutAgreementNoPartnerDebt','LossPendingOwnerSplitDecision')");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.SupplierReturnId).HasColumnName("supplier_return_id");
        e.Property(x => x.PartnerId).HasColumnName("partner_id");
        e.Property(x => x.UnitId).HasColumnName("unit_id");
        e.Property(x => x.AcquisitionCost).HasColumnName("acquisition_cost").HasPrecision(18, 2);
        e.Property(x => x.RecoveredAmount).HasColumnName("recovered_amount").HasPrecision(18, 2);
        e.Property(x => x.VarianceAmount).HasColumnName("variance_amount").HasPrecision(18, 2);
        e.Property(x => x.SettlementType).HasColumnName("settlement_type").HasMaxLength(24).IsRequired();
        e.Property(x => x.CashCollected).HasColumnName("cash_collected");
        e.Property(x => x.LossSharingEnabled).HasColumnName("loss_sharing_enabled");
        e.Property(x => x.PartnerDebtCreated).HasColumnName("partner_debt_created").HasPrecision(18, 2);
        e.Property(x => x.PriorSaleEarningReversed).HasColumnName("prior_sale_earning_reversed");
        e.Property(x => x.OutcomeStatus).HasColumnName("outcome_status").HasMaxLength(48).IsRequired();
        e.Property(x => x.RequiresOwnerDecision).HasColumnName("requires_owner_decision");
        e.Property(x => x.Note).HasColumnName("note").HasMaxLength(500);
        e.Property(x => x.ActorUserAccountId).HasColumnName("actor_user_account_id");
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.HasIndex(x => x.SupplierReturnId).IsUnique().HasDatabaseName("ux_partner_return_settlements_return");
        e.HasIndex(x => x.PartnerId).HasDatabaseName("ix_partner_return_settlements_partner");
        e.HasIndex(x => x.UnitId).HasDatabaseName("ix_partner_return_settlements_unit");
        e.HasOne<Partner>().WithMany().HasForeignKey(x => x.PartnerId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<SupplierReturn>().WithMany().HasForeignKey(x => x.SupplierReturnId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CommissionBeneficiaryConfiguration : IEntityTypeConfiguration<CommissionBeneficiary>
{
    public void Configure(EntityTypeBuilder<CommissionBeneficiary> e)
    {
        e.ToTable("commission_beneficiaries", t =>
        {
            t.HasCheckConstraint("ck_commission_beneficiaries_kind", "kind IN ('Employee','Broker')");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.Kind).HasColumnName("kind").HasMaxLength(16).IsRequired();
        e.Property(x => x.Name).HasColumnName("name").HasMaxLength(CommissionRules.MaxNameLength).IsRequired();
        e.Property(x => x.Phone).HasColumnName("phone").HasMaxLength(CommissionRules.MaxPhoneLength);
        e.Property(x => x.UserAccountId).HasColumnName("user_account_id");
        e.Property(x => x.IsActive).HasColumnName("is_active").HasDefaultValue(true);
        e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(CommissionRules.MaxNotesLength);
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(CommissionRules.MaxIdempotencyKeyLength);
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.RowVersion).HasColumnName("row_version").HasDefaultValue(1L).IsConcurrencyToken();
        e.HasIndex(x => x.Name).HasDatabaseName("ix_commission_beneficiaries_name");
        e.HasIndex(x => x.UserAccountId)
            .HasDatabaseName("ix_commission_beneficiaries_user")
            .HasFilter("user_account_id IS NOT NULL");
        e.HasIndex(x => x.IdempotencyKey)
            .IsUnique()
            .HasDatabaseName("ux_commission_beneficiaries_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
    }
}

internal sealed class ItemCommissionAgreementConfiguration : IEntityTypeConfiguration<ItemCommissionAgreement>
{
    public void Configure(EntityTypeBuilder<ItemCommissionAgreement> e)
    {
        e.ToTable("item_commission_agreements", t =>
        {
            t.HasCheckConstraint("ck_item_commission_agreements_basis",
                "basis IN ('PurchaseNetPercent','PurchaseProfitPercent','SaleFixedAmount','SaleNetPercent')");
            t.HasCheckConstraint("ck_item_commission_agreements_status", "status IN ('Active','Cancelled')");
            t.HasCheckConstraint("ck_item_commission_agreements_target", "purchase_line_id IS NOT NULL OR unit_id IS NOT NULL");
            t.HasCheckConstraint("ck_item_commission_agreements_terms",
                "(basis = 'SaleFixedAmount' AND fixed_amount > 0 AND rate_percent IS NULL) OR (basis <> 'SaleFixedAmount' AND rate_percent > 0 AND rate_percent <= 100 AND fixed_amount IS NULL)");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.BeneficiaryId).HasColumnName("beneficiary_id");
        e.Property(x => x.PurchaseId).HasColumnName("purchase_id");
        e.Property(x => x.PurchaseLineId).HasColumnName("purchase_line_id");
        e.Property(x => x.UnitId).HasColumnName("unit_id");
        e.Property(x => x.Basis).HasColumnName("basis").HasMaxLength(32).IsRequired();
        e.Property(x => x.RatePercent).HasColumnName("rate_percent").HasPrecision(5, 2);
        e.Property(x => x.FixedAmount).HasColumnName("fixed_amount").HasPrecision(18, 2);
        e.Property(x => x.Status).HasColumnName("status").HasMaxLength(16).IsRequired();
        e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(CommissionRules.MaxNotesLength);
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(CommissionRules.MaxIdempotencyKeyLength);
        e.Property(x => x.CancelIdempotencyKey).HasColumnName("cancel_idempotency_key").HasMaxLength(CommissionRules.MaxIdempotencyKeyLength);
        e.Property(x => x.CreatedByUserAccountId).HasColumnName("created_by_user_account_id");
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.CancelledAtUtc).HasColumnName("cancelled_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.CancelledByUserAccountId).HasColumnName("cancelled_by_user_account_id");
        e.Property(x => x.RowVersion).HasColumnName("row_version").HasDefaultValue(1L).IsConcurrencyToken();
        e.HasIndex(x => x.BeneficiaryId).HasDatabaseName("ix_item_commission_agreements_beneficiary");
        e.HasIndex(x => x.PurchaseId).HasDatabaseName("ix_item_commission_agreements_purchase");
        e.HasIndex(x => x.PurchaseLineId).HasDatabaseName("ix_item_commission_agreements_line");
        e.HasIndex(x => x.UnitId).HasDatabaseName("ix_item_commission_agreements_unit");
        e.HasIndex(x => x.IdempotencyKey)
            .IsUnique()
            .HasDatabaseName("ux_item_commission_agreements_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
        e.HasIndex(x => new { x.BeneficiaryId, x.CreatedAtUtc, x.Id })
            .HasDatabaseName("ix_item_commission_agreements_beneficiary_created");
        e.HasIndex(x => new { x.PurchaseId, x.Status })
            .HasDatabaseName("ix_item_commission_agreements_purchase_status");
        e.HasOne<CommissionBeneficiary>().WithMany().HasForeignKey(x => x.BeneficiaryId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CommissionLedgerEntryConfiguration : IEntityTypeConfiguration<CommissionLedgerEntry>
{
    public void Configure(EntityTypeBuilder<CommissionLedgerEntry> e)
    {
        e.ToTable("commission_ledger_entries", t =>
        {
            t.HasCheckConstraint("ck_commission_ledger_basis",
                "basis IN ('PurchaseNetPercent','PurchaseProfitPercent','SaleFixedAmount','SaleNetPercent')");
            t.HasCheckConstraint("ck_commission_ledger_type", "entry_type IN ('Accrual','Reversal')");
            t.HasCheckConstraint("ck_commission_ledger_status",
                "status IN ('Accrued','Paid','Reversed','ReversedAfterPayoutReview')");
            t.HasCheckConstraint("ck_commission_ledger_source",
                "source_event_type IN ('PurchaseReceipt','SupplierReturn','OrderCompleted','CustomerReturn')");
            t.HasCheckConstraint("ck_commission_ledger_paid", "paid_amount >= 0");
            t.HasCheckConstraint("ck_commission_ledger_reversed_paid", "reversed_paid_amount >= 0");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.AgreementId).HasColumnName("agreement_id");
        e.Property(x => x.BeneficiaryId).HasColumnName("beneficiary_id");
        e.Property(x => x.UnitId).HasColumnName("unit_id");
        e.Property(x => x.PurchaseId).HasColumnName("purchase_id");
        e.Property(x => x.PurchaseLineId).HasColumnName("purchase_line_id");
        e.Property(x => x.OrderId).HasColumnName("order_id");
        e.Property(x => x.Basis).HasColumnName("basis").HasMaxLength(32).IsRequired();
        e.Property(x => x.BasisAmount).HasColumnName("basis_amount").HasPrecision(18, 2);
        e.Property(x => x.RatePercent).HasColumnName("rate_percent").HasPrecision(5, 2);
        e.Property(x => x.FixedAmount).HasColumnName("fixed_amount").HasPrecision(18, 2);
        e.Property(x => x.Amount).HasColumnName("amount").HasPrecision(18, 2);
        e.Property(x => x.PaidAmount).HasColumnName("paid_amount").HasPrecision(18, 2);
        e.Property(x => x.ReversedPaidAmount).HasColumnName("reversed_paid_amount").HasPrecision(18, 2).HasDefaultValue(0m);
        e.Property(x => x.EntryType).HasColumnName("entry_type").HasMaxLength(16).IsRequired();
        e.Property(x => x.Status).HasColumnName("status").HasMaxLength(32).IsRequired();
        e.Property(x => x.SourceEventType).HasColumnName("source_event_type").HasMaxLength(32).IsRequired();
        e.Property(x => x.SourceEventId).HasColumnName("source_event_id");
        e.Property(x => x.ReversedEntryId).HasColumnName("reversed_entry_id");
        e.Property(x => x.Note).HasColumnName("note").HasMaxLength(CommissionRules.MaxNotesLength);
        e.Property(x => x.ActorUserAccountId).HasColumnName("actor_user_account_id");
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.HasIndex(x => x.BeneficiaryId).HasDatabaseName("ix_commission_ledger_beneficiary");
        e.HasIndex(x => x.AgreementId).HasDatabaseName("ix_commission_ledger_agreement");
        e.HasIndex(x => x.UnitId).HasDatabaseName("ix_commission_ledger_unit");
        e.HasIndex(x => x.SourceEventId).HasDatabaseName("ix_commission_ledger_source");
        e.HasIndex(x => new { x.AgreementId, x.UnitId, x.EntryType, x.SourceEventId })
            .IsUnique()
            .HasDatabaseName("ux_commission_ledger_idempotency")
            .HasFilter("unit_id IS NOT NULL");
        e.HasIndex(x => new { x.BeneficiaryId, x.CreatedAtUtc, x.Id })
            .HasDatabaseName("ix_commission_ledger_beneficiary_created");
        e.HasIndex(x => new { x.BeneficiaryId, x.CreatedAtUtc, x.Id })
            .HasDatabaseName("ix_commission_ledger_beneficiary_payable")
            .HasFilter("entry_type = 'Accrual' AND status = 'Accrued'");
        e.HasOne<ItemCommissionAgreement>().WithMany().HasForeignKey(x => x.AgreementId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<CommissionBeneficiary>().WithMany().HasForeignKey(x => x.BeneficiaryId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CommissionPayoutConfiguration : IEntityTypeConfiguration<CommissionPayout>
{
    public void Configure(EntityTypeBuilder<CommissionPayout> e)
    {
        e.ToTable("commission_payouts", t =>
        {
            t.HasCheckConstraint("ck_commission_payouts_amount", "amount > 0");
            t.HasCheckConstraint("ck_commission_payouts_method", "method IN ('Cash','InstaPay','Wallet','BankTransfer')");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.BeneficiaryId).HasColumnName("beneficiary_id");
        e.Property(x => x.Amount).HasColumnName("amount").HasPrecision(18, 2);
        e.Property(x => x.Method).HasColumnName("method").HasMaxLength(24).IsRequired();
        e.Property(x => x.MoneyAccountId).HasColumnName("money_account_id");
        e.Property(x => x.OccurredOn).HasColumnName("occurred_on").HasColumnType("date");
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(CommissionRules.MaxIdempotencyKeyLength);
        e.Property(x => x.Reference).HasColumnName("reference").HasMaxLength(CommissionRules.MaxReferenceLength);
        e.Property(x => x.Note).HasColumnName("note").HasMaxLength(CommissionRules.MaxNotesLength);
        e.Property(x => x.ActorUserAccountId).HasColumnName("actor_user_account_id");
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.HasIndex(x => x.BeneficiaryId).HasDatabaseName("ix_commission_payouts_beneficiary");
        e.HasIndex(x => x.MoneyAccountId).HasDatabaseName("ix_commission_payouts_account");
        e.HasIndex(x => new { x.BeneficiaryId, x.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("ux_commission_payouts_beneficiary_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
        e.HasIndex(x => new { x.BeneficiaryId, x.OccurredOn, x.CreatedAtUtc, x.Id })
            .HasDatabaseName("ix_commission_payouts_beneficiary_occurred");
        e.HasOne<CommissionBeneficiary>().WithMany().HasForeignKey(x => x.BeneficiaryId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<MoneyAccount>().WithMany().HasForeignKey(x => x.MoneyAccountId).OnDelete(DeleteBehavior.Restrict);
    }
}
