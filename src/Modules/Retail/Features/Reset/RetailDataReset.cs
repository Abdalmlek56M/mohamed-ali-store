using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Reset;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// The Retail part of the selective reset: orders/warranties/returns, stock/builds/receipts, and finance/expenses/payroll/partners.
/// Kept: money accounts (their balance falls back to the opening balance), partners, expense types, staff salary templates,
/// the blacklist and coupons. Audit logs are never touched.
/// </summary>
public sealed class RetailDataReset(IDbContextFactory<RetailDbContext> contextFactory) : IDataResetSource
{
    private static readonly string[] OrderTables =
    [
        "warranty_extensions", "warranties", "order_returns", "supplier_returns", "stocktake_scans", "stocktake_sessions",
        "order_payments", "order_item_components", "order_items", "order_events",
        "invoices", "invoice_counters", "store_orders"
    ];

    private static readonly string[] StockTables =
    [
        "assembly_units", "assemblies", "inventory_units", "stock_item_old_slugs", "stock_items", "stock_imports", "purchase_receipts"
    ];

    private static readonly string[] FinanceTables =
    [
        "money_movements", "staff_payroll_payments", "partner_adjustments", "partner_settlements",
        "partner_earnings", "partner_capital_entries", "retail_expenses", "recurring_expenses"
    ];

    public async Task<int> ResetAsync(IReadOnlySet<string> sections, CancellationToken cancellationToken = default)
    {
        var tables = new List<string>();
        if (sections.Contains(DataResetRules.Orders)) tables.AddRange(OrderTables);
        if (sections.Contains(DataResetRules.Stock)) tables.AddRange(StockTables);
        if (sections.Contains(DataResetRules.Finance)) tables.AddRange(FinanceTables);
        if (tables.Count == 0) return 0;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var deleted = await TableReset.DeleteAllAsync(db, tables, cancellationToken);
        if (sections.Contains(DataResetRules.Finance))
            await db.Database.ExecuteSqlRawAsync("UPDATE staff_salaries SET recurring_expense_id = NULL WHERE recurring_expense_id IS NOT NULL", cancellationToken);
        return deleted;
    }
}
