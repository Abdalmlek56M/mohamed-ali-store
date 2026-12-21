using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace HardwareStore.Modules.Retail;

/// <summary>PostgreSQL sequences behind the public codes (MA-0001, BLD-01).</summary>
internal static class CodeSequence
{
    public const string StockItem = "stock_item_code_seq";
    public const string Assembly = "assembly_code_seq";
}

/// <summary>Query and transaction helpers shared by the Retail features.</summary>
internal static class RetailQueries
{
    /// <summary>Pending unit returns reserve part of the linked order's collected payments.</summary>
    public static IQueryable<OrderReturn> PendingLinkedReturns(this RetailDbContext db) =>
        db.OrderReturns.AsNoTracking().Where(entry => entry.OrderId != null && entry.OrderItemId != null
            && entry.UnitId != null && entry.Status == ReturnStatus.PendingInspection && entry.RefundAmount > 0m);

    /// <summary>Stock identity captured when an order's downgraded return was opened, before any re-listing.</summary>
    public static async Task<Dictionary<(Guid OrderItemId, Guid UnitId), ReturnedSaleStock>> ReturnedSaleStockAsync(
        this RetailDbContext db, Guid orderId, CancellationToken cancellationToken)
    {
        var rows = await (
            from entry in db.OrderReturns.AsNoTracking()
            join unit in db.Units.AsNoTracking() on entry.UnitId equals unit.Id
            join original in db.StockItems.AsNoTracking() on entry.ItemCode equals original.Code
            where entry.OrderId == orderId && entry.OrderItemId != null && entry.Status == ReturnStatus.Inspected
                && (entry.InspectionCondition == "Used" || entry.InspectionCondition == "Open Box")
                && unit.StockItemId != original.Id && original.Condition == StockCondition.New
            select new { OrderItemId = entry.OrderItemId!.Value, unit.Id, original.Code, entry.ItemName, original.Condition, original.CategoryId })
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(row => (row.OrderItemId, row.Id),
            row => new ReturnedSaleStock(row.Code, row.ItemName, row.Condition, row.CategoryId));
    }

    /// <summary>Loads assemblies with their component links, units and the stock items those units belong to.</summary>
    public static IQueryable<Assembly> WithUnits(this IQueryable<Assembly> query) =>
        query.Include(a => a.Units).ThenInclude(link => link.Unit).ThenInclude(unit => unit.StockItem);

    /// <summary>Loads orders with items, their stock components, payments, pre-delivery refunds and the event history.</summary>
    public static IQueryable<StoreOrder> WithDetails(this IQueryable<StoreOrder> query) =>
        query.Include(order => order.Items).ThenInclude(item => item.Components).Include(order => order.Events)
            .Include(order => order.Payments).Include(order => order.PreDeliveryRefunds).AsSplitQuery();

    /// <summary>Row-locks an order for the rest of the current transaction.</summary>
    public static Task LockOrderAsync(this RetailDbContext db, Guid id, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlRawAsync("SELECT 1 FROM store_orders WHERE id = {0} FOR UPDATE", new object[] { id }, cancellationToken);

    /// <summary>Row-locks a partner for the rest of the current transaction (serializes capital and month-close postings).</summary>
    public static Task LockPartnerAsync(this RetailDbContext db, Guid id, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlRawAsync("SELECT 1 FROM partners WHERE id = {0} FOR UPDATE", new object[] { id }, cancellationToken);

    /// <summary>True when the save failed on a unique index (a concurrent duplicate).</summary>
    public static bool IsUniqueViolation(this DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    /// <summary>Takes the next number of a code sequence and formats it (e.g. <c>MA-0142</c>).</summary>
    public static async Task<string> NextCodeAsync(this RetailDbContext db, string sequence, string prefix, CancellationToken cancellationToken)
    {
        var number = await db.Database.SqlQueryRaw<long>("SELECT nextval({0}::regclass) AS \"Value\"", sequence).SingleAsync(cancellationToken);
        return PublicCode.Format(prefix, number);
    }

    /// <summary>Rolls back without hiding the exception that caused the rollback.</summary>
    public static async Task RollbackQuietlyAsync(this IDbContextTransaction transaction)
    {
        try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
    }
}

internal sealed record ReturnedSaleStock(string Code, string? Name, string Condition, Guid? CategoryId);
