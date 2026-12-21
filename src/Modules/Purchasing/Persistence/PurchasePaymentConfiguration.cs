using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HardwareStore.Modules.Purchasing;

internal sealed class PurchasePaymentConfiguration : IEntityTypeConfiguration<PurchasePayment>
{
    public void Configure(EntityTypeBuilder<PurchasePayment> e)
    {
        e.ToTable("purchase_payments", t =>
        {
            t.HasCheckConstraint("ck_purchase_payments_amount", "amount > 0");
            t.HasCheckConstraint("ck_purchase_payments_method", "method IN ('Cash','InstaPay','Wallet','BankTransfer','CreditApplied')");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.PurchaseId).HasColumnName("purchase_id");
        e.Property(x => x.SellerId).HasColumnName("seller_id");
        e.Property(x => x.Method).HasColumnName("method").HasMaxLength(24).IsRequired();
        e.Property(x => x.MoneyAccountId).HasColumnName("money_account_id");
        e.Property(x => x.Amount).HasColumnName("amount").HasPrecision(18, 2);
        e.Property(x => x.OccurredOn).HasColumnName("occurred_on").HasColumnType("date");
        e.Property(x => x.PaidAtUtc).HasColumnName("paid_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.ActorUserAccountId).HasColumnName("actor_user_account_id");
        e.Property(x => x.IsAdvance).HasColumnName("is_advance");
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(128);
        e.Property(x => x.Reference).HasColumnName("reference").HasMaxLength(120);
        e.Property(x => x.Note).HasColumnName("note").HasMaxLength(500);
        e.HasIndex(x => x.PurchaseId).HasDatabaseName("ix_purchase_payments_purchase");
        e.HasIndex(x => x.SellerId).HasDatabaseName("ix_purchase_payments_seller");
        e.HasIndex(x => new { x.PurchaseId, x.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("ux_purchase_payments_purchase_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
    }
}
