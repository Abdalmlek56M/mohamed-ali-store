using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Purchasing;

public sealed class PurchasingDbContext(DbContextOptions<PurchasingDbContext> options) : DbContext(options)
{
    public DbSet<Seller> Sellers => Set<Seller>();
    public DbSet<Purchase> Purchases => Set<Purchase>();
    public DbSet<PurchaseLine> PurchaseLines => Set<PurchaseLine>();
    public DbSet<PurchasePayment> PurchasePayments => Set<PurchasePayment>();
    public DbSet<PurchaseReceiptBatch> ReceiptBatches => Set<PurchaseReceiptBatch>();
    public DbSet<PurchaseReceiptBatchLine> ReceiptBatchLines => Set<PurchaseReceiptBatchLine>();
    public DbSet<SupplierCreditEntry> SupplierCreditEntries => Set<SupplierCreditEntry>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.ApplyConfiguration(new SellerConfiguration());
        model.ApplyConfiguration(new PurchaseConfiguration());
        model.ApplyConfiguration(new PurchaseLineConfiguration());
        model.ApplyConfiguration(new PurchasePaymentConfiguration());
        model.ApplyConfiguration(new PurchaseReceiptBatchConfiguration());
        model.ApplyConfiguration(new PurchaseReceiptBatchLineConfiguration());
        model.ApplyConfiguration(new SupplierCreditConfiguration());
    }
}
