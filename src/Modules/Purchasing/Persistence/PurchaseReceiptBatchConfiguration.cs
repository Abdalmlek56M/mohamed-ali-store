using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace HardwareStore.Modules.Purchasing;

internal sealed class PurchaseReceiptBatchConfiguration : IEntityTypeConfiguration<PurchaseReceiptBatch>
{
    public void Configure(EntityTypeBuilder<PurchaseReceiptBatch> e)
    {
        e.ToTable("purchase_receipt_batches", t =>
        {
            t.HasCheckConstraint("ck_purchase_receipt_batches_qty", "total_quantity > 0");
            t.HasCheckConstraint("ck_purchase_receipt_batches_num", "batch_number >= 1");
            t.HasCheckConstraint("ck_purchase_receipt_batches_total", "batch_total >= 0");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.PurchaseId).HasColumnName("purchase_id");
        e.Property(x => x.BatchNumber).HasColumnName("batch_number");
        e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(128);
        e.Property(x => x.ReceivedByUserAccountId).HasColumnName("received_by_user_account_id");
        e.Property(x => x.ReceivedAtUtc).HasColumnName("received_at_utc").HasColumnType("timestamp with time zone");
        e.Property(x => x.TotalQuantity).HasColumnName("total_quantity");
        e.Property(x => x.BatchTotal).HasColumnName("batch_total").HasPrecision(18, 2);
        e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(1000);
        e.HasIndex(x => new { x.PurchaseId, x.BatchNumber }).IsUnique().HasDatabaseName("ux_purchase_receipt_batches_number");
        e.HasIndex(x => new { x.PurchaseId, x.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("ux_purchase_receipt_batches_idempotency")
            .HasFilter("idempotency_key IS NOT NULL");
        e.HasMany(x => x.Lines).WithOne().HasForeignKey(line => line.BatchId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class PurchaseReceiptBatchLineConfiguration : IEntityTypeConfiguration<PurchaseReceiptBatchLine>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public void Configure(EntityTypeBuilder<PurchaseReceiptBatchLine> e)
    {
        e.ToTable("purchase_receipt_batch_lines", t =>
        {
            t.HasCheckConstraint("ck_purchase_receipt_batch_lines_qty", "quantity > 0");
            t.HasCheckConstraint("ck_purchase_receipt_batch_lines_money", "unit_cost >= 0 AND line_total >= 0");
        });
        e.HasKey(x => x.Id);
        e.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        e.Property(x => x.BatchId).HasColumnName("batch_id");
        e.Property(x => x.PurchaseLineId).HasColumnName("purchase_line_id");
        e.Property(x => x.Quantity).HasColumnName("quantity");
        e.Property(x => x.UnitCost).HasColumnName("unit_cost").HasPrecision(18, 2);
        e.Property(x => x.LineTotal).HasColumnName("line_total").HasPrecision(18, 2);
        e.Property(x => x.SerialNumbers).HasColumnName("serial_numbers").HasColumnType("jsonb").IsRequired().HasDefaultValueSql("'[]'::jsonb")
            .HasConversion(
                new ValueConverter<List<string>, string>(value => JsonSerializer.Serialize(value, Json),
                    text => JsonSerializer.Deserialize<List<string>>(text, Json) ?? new()),
                new ValueComparer<List<string>>(
                    (left, right) => JsonSerializer.Serialize(left, Json) == JsonSerializer.Serialize(right, Json),
                    value => JsonSerializer.Serialize(value, Json).GetHashCode(),
                    value => JsonSerializer.Deserialize<List<string>>(JsonSerializer.Serialize(value, Json), Json)!));
        e.HasIndex(x => x.BatchId).HasDatabaseName("ix_purchase_receipt_batch_lines_batch");
        e.HasIndex(x => x.PurchaseLineId).HasDatabaseName("ix_purchase_receipt_batch_lines_line");
        e.HasOne<PurchaseLine>().WithMany().HasForeignKey(x => x.PurchaseLineId).OnDelete(DeleteBehavior.Restrict);
    }
}
