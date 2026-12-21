using HardwareStore.Common.Domain;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;

/// <summary>Links that cannot be enforced by foreign keys across the reset sections.</summary>
public sealed record ResetDependencies(bool OrderFinance, bool StockFinance, bool CustomerSupplier)
{
    public void Validate(IReadOnlySet<string> selected)
    {
        var orders = selected.Contains(DataResetRules.Orders);
        var stock = selected.Contains(DataResetRules.Stock);
        var finance = selected.Contains(DataResetRules.Finance);
        if (CustomerSupplier && selected.Contains(DataResetRules.Customers) && !stock)
            throw new DataResetException(409, "A customer is linked to a retained supplier. Review Customers and Stock before resetting.");
        if (OrderFinance && orders != finance)
            throw new DataResetException(409, "Linked orders and financial records require selecting both Orders and Finance.");
        if (StockFinance && stock != finance)
            throw new DataResetException(409, "Linked stock and financial records require selecting both Stock and Finance.");
    }
}

public sealed class DataResetDependencies(
    IDbContextFactory<RetailDbContext> retail,
    IDbContextFactory<PurchasingDbContext> purchasing,
    IDbContextFactory<IdentityDbContext> identity)
{
    public async Task<ResetDependencies> ReadAsync(CancellationToken ct)
    {
        await using var db = await retail.CreateDbContextAsync(ct);
        var orderFinance = await db.MoneyMovements.AnyAsync(m => m.Source == MoneySource.Sale ||
                m.Source == MoneySource.Refund || m.Source == MoneySource.PreDeliveryRefund, ct)
            || await db.OrderPayments.AnyAsync(ct)
            || await db.OrderPreDeliveryRefunds.AnyAsync(ct)
            || await db.CommissionLedgerEntries.AnyAsync(c => c.OrderId != null, ct)
            || await db.Expenses.AnyAsync(e => e.OrderId != null, ct)
            || await db.PartnerEarnings.AnyAsync(e => e.OrderId != null || e.OrderItemId != null || e.OrderItemComponentId != null, ct)
            || await db.PartnerAdjustments.AnyAsync(a => a.OrderReturnId != null, ct);
        var stockFinance = await db.MoneyMovements.AnyAsync(m => m.Source == MoneySource.Purchase ||
                m.Source == MoneySource.PurchaseReversal || m.Source == MoneySource.SupplierRefund, ct)
            || await db.ItemCommissionAgreements.AnyAsync(ct)
            || await db.CommissionLedgerEntries.AnyAsync(c => c.PurchaseId != null || c.PurchaseLineId != null || c.UnitId != null, ct)
            || await db.Expenses.AnyAsync(e => e.UnitId != null || e.AssemblyId != null, ct)
            || await db.PartnerReturnSettlements.AnyAsync(ct)
            || await db.PartnerEarnings.AnyAsync(e => e.UnitId != null, ct);
        return new(orderFinance, stockFinance, await HasCustomerSupplierAsync(ct));
    }

    private async Task<bool> HasCustomerSupplierAsync(CancellationToken ct)
    {
        await using var suppliers = await purchasing.CreateDbContextAsync(ct);
        await using var users = await identity.CreateDbContextAsync(ct);
        var people = suppliers.Sellers.Where(s => s.PersonId != null).Select(s => s.PersonId!.Value);
        var customers = users.UserAccounts.Customers();
        // Bound the cross-module lookup even for a large supplier directory.
        Guid? cursor = null;
        const int size = 512;
        while (true)
        {
            var page = await (cursor is Guid after ? people.Where(id => id.CompareTo(after) > 0) : people)
                .OrderBy(id => id).Take(size).ToArrayAsync(ct);
            if (page.Length == 0) return false;
            if (await customers.AnyAsync(c => page.Contains(c.PersonId), ct)) return true;
            if (page.Length < size) return false;
            cursor = page[^1];
        }
    }
}
