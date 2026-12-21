using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace HardwareStore.Modules.Purchasing;

internal sealed class SupplierCreditConfiguration : IEntityTypeConfiguration<SupplierCreditEntry>
{
    public void Configure(EntityTypeBuilder<SupplierCreditEntry> e)
    {
        e.ToTable("supplier_credit_entries", t =>
        {
            t.HasCheckConstraint("ck_supplier_credit_entries_type", "entry_type IN ('Issued','Applied','Reversed')");
            t.HasCheckConstraint("ck_supplier_credit_entries_amount", "amount <> 0");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.SellerId).HasColumnName("seller_id");
        e.Property(x => x.EntryType).HasColumnName("entry_type").HasMaxLength(16).IsRequired();
        e.Property(x => x.Amount).HasColumnName("amount").HasPrecision(18, 2);
        e.Property(x => x.SourceSupplierReturnId).HasColumnName("source_supplier_return_id");
        e.Property(x => x.PurchaseId).HasColumnName("purchase_id");
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(128);
        e.Property(x => x.Reference).HasColumnName("reference").HasMaxLength(120);
        e.Property(x => x.Note).HasColumnName("note").HasMaxLength(500);
        e.Property(x => x.ActorUserAccountId).HasColumnName("actor_user_account_id");
        e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc").HasColumnType("timestamp with time zone");
        e.HasIndex(x => x.SellerId).HasDatabaseName("ix_supplier_credit_entries_seller");
        e.HasIndex(x => new { x.SellerId, x.CreatedAtUtc, x.Id }).HasDatabaseName("ix_supplier_credit_entries_seller_created");
        e.HasIndex(x => x.PurchaseId).HasDatabaseName("ix_supplier_credit_entries_purchase");
        e.HasIndex(x => x.SourceSupplierReturnId)
            .IsUnique()
            .HasDatabaseName("ux_supplier_credit_entries_return_issued")
            .HasFilter("entry_type = 'Issued' AND source_supplier_return_id IS NOT NULL");
        e.HasIndex(x => new { x.SellerId, x.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("ux_supplier_credit_entries_seller_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
        e.HasOne<Seller>().WithMany().HasForeignKey(x => x.SellerId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Purchase>().WithMany().HasForeignKey(x => x.PurchaseId).OnDelete(DeleteBehavior.Restrict);
    }
}
