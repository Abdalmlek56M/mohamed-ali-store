using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Retail datasets for the file export (orders, stock items, money movements). Rows are limited to
/// <see cref="ExportRules.ReadLimit"/> so the caller can tell "too many" from "just enough"; the range is in Cairo business days.
/// </summary>
public sealed class RetailExportService(IDbContextFactory<RetailDbContext> contextFactory, TimeZoneInfo businessZone)
{
    /// <summary>Orders created in the range. Phone, email and address are included only when <paramref name="includeContact"/> is true.</summary>
    public async Task<ExportTable> OrdersAsync(DateOnly from, DateOnly to, bool includeContact, CancellationToken cancellationToken = default)
    {
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var orders = await db.Orders.AsNoTracking().Where(order => order.CreatedAtUtc >= fromUtc && order.CreatedAtUtc < toUtc)
            .OrderBy(order => order.CreatedAtUtc).Take(ExportRules.ReadLimit).ToListAsync(cancellationToken);
        List<string> columns = ["reference", "created", "channel", "status", "payment status", "payment method", "fulfillment", "customer"];
        if (includeContact) columns.AddRange(["phone", "email", "governorate", "area", "street", "building"]);
        columns.AddRange(["lead source", "subtotal", "delivery fee", "total", "paid", "refunded", "blacklisted"]);
        return new ExportTable(columns, [.. orders.Select(order => OrderRow(order, includeContact))]);
    }

    private IReadOnlyList<ExportCell> OrderRow(StoreOrder order, bool includeContact)
    {
        List<ExportCell> cells =
        [
            ExportCell.Text(order.Reference), ExportCell.Instant(order.CreatedAtUtc, businessZone), ExportCell.Text(order.Channel),
            ExportCell.Text(order.Status), ExportCell.Text(order.PaymentStatus), ExportCell.Text(order.PaymentMethod),
            ExportCell.Text(order.FulfillmentMethod), ExportCell.Text(order.CustomerName)
        ];
        if (includeContact)
            cells.AddRange([ExportCell.Text(order.PhoneNumber), ExportCell.Text(order.CustomerEmail), ExportCell.Text(order.Governorate),
                ExportCell.Text(order.Area), ExportCell.Text(order.Street), ExportCell.Text(order.Building)]);
        cells.AddRange([ExportCell.Text(order.LeadSource), ExportCell.Number(order.Subtotal), ExportCell.Number(order.DeliveryFee),
            ExportCell.Number(order.Total), ExportCell.Number(order.PaidAmount), ExportCell.Number(order.RefundedAmount),
            ExportCell.Flag(order.IsBlacklisted)]);
        return cells;
    }

    /// <summary>Stock items listed in the range. Cost and profit columns (from the units in stock) only with <paramref name="includeCosts"/>.</summary>
    public async Task<ExportTable> StockItemsAsync(DateOnly from, DateOnly to, bool includeCosts, CancellationToken cancellationToken = default)
    {
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = await db.StockItems.AsNoTracking().Include(item => item.Units)
            .Where(item => item.CreatedAtUtc >= fromUtc && item.CreatedAtUtc < toUtc)
            .OrderBy(item => item.CreatedAtUtc).Take(ExportRules.ReadLimit).AsSplitQuery().ToListAsync(cancellationToken);
        List<string> columns = ["code", "condition", "model", "price", "price with board", "price alone", "available", "hidden", "warranty", "listed"];
        if (includeCosts) columns.AddRange(["stock cost", "potential profit"]);
        return new ExportTable(columns, [.. items.Select(item => StockItemRow(item, includeCosts))]);
    }

    private IReadOnlyList<ExportCell> StockItemRow(StockItem item, bool includeCosts)
    {
        var available = item.Units.Where(unit => unit.Status == UnitStatus.Available).ToList();
        List<ExportCell> cells =
        [
            ExportCell.Text(item.Code), ExportCell.Text(item.Condition), ExportCell.Text(item.ModelName), ExportCell.Number(item.Price),
            ExportCell.Number(item.WithBoardExtra), ExportCell.Number(item.AloneExtra), ExportCell.Number(available.Count),
            ExportCell.Flag(item.IsHidden), ExportCell.Text(item.WarrantyLabel), ExportCell.Instant(item.CreatedAtUtc, businessZone)
        ];
        if (includeCosts)
        {
            var counted = available.Where(unit => StockValueRules.Counts(unit, item)).ToList();
            var cost = counted.Sum(unit => unit.AcquisitionCost);
            var heldCost = item.Units.Where(unit => unit.Status == UnitStatus.AwaitingStockReview && StockValueRules.Counts(unit, item))
                .Sum(unit => unit.AcquisitionCost);
            cells.AddRange([ExportCell.Number(cost + heldCost), ExportCell.Number(item.Price * counted.Count - cost)]);
        }
        return cells;
    }

    /// <summary>Every money movement of every account that happened in the range.</summary>
    public async Task<ExportTable> MoneyMovementsAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var accounts = await db.MoneyAccounts.AsNoTracking().ToDictionaryAsync(account => account.Id, account => account.Name, cancellationToken);
        var movements = await db.MoneyMovements.AsNoTracking().Where(item => item.OccurredOn >= from && item.OccurredOn <= to)
            .OrderBy(item => item.OccurredOn).ThenBy(item => item.CreatedAtUtc).Take(ExportRules.ReadLimit).ToListAsync(cancellationToken);
        return new ExportTable(["date", "account", "amount", "source", "reference", "note"], [.. movements.Select(item =>
            (IReadOnlyList<ExportCell>)[ExportCell.Date(item.OccurredOn), ExportCell.Text(accounts.GetValueOrDefault(item.AccountId)),
                ExportCell.Number(item.Amount), ExportCell.Text(item.Source), ExportCell.Text(item.Reference), ExportCell.Text(item.Note)])]);
    }

    /// <summary>Customer sales returns created in the range.</summary>
    public async Task<ExportTable> ReturnsAsync(DateOnly from, DateOnly to, bool includeContact = false, CancellationToken cancellationToken = default)
    {
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.OrderReturns.AsNoTracking()
            .Where(item => item.CreatedAtUtc >= fromUtc && item.CreatedAtUtc < toUtc)
            .OrderByDescending(item => item.CreatedAtUtc).Take(ExportRules.ReadLimit).ToListAsync(cancellationToken);
        return new ExportTable(
            ["created", "status", "category", "manual", "item code", "item name", "customer", "phone", "refund", "condition", "reason", "notes"],
            [.. rows.Select(item => (IReadOnlyList<ExportCell>)
            [
                ExportCell.Instant(item.CreatedAtUtc, businessZone), ExportCell.Text(item.Status), ExportCell.Text(item.Category),
                ExportCell.Flag(item.IsManual), ExportCell.Text(item.ItemCode), ExportCell.Text(item.ItemName),
                ExportCell.Text(item.CustomerName),
                ExportCell.Text(includeContact ? item.CustomerPhone : (item.CustomerPhone is null ? null : WarrantyRules.MaskPhone(item.CustomerPhone))),
                ExportCell.Number(item.RefundAmount),
                ExportCell.Text(item.InspectionCondition), ExportCell.Text(item.Reason), ExportCell.Text(item.InspectionNotes)
            ])]);
    }

    /// <summary>Supplier purchase returns recorded in the range. Serial and refund columns are included only when authorized.</summary>
    public async Task<ExportTable> SupplierReturnsAsync(DateOnly from, DateOnly to, bool includeCosts = true, bool includeSerials = false,
        CancellationToken cancellationToken = default)
    {
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.SupplierReturns.AsNoTracking()
            .Where(item => item.CreatedAtUtc >= fromUtc && item.CreatedAtUtc < toUtc)
            .OrderByDescending(item => item.CreatedAtUtc).Take(ExportRules.ReadLimit).ToListAsync(cancellationToken);
        List<string> columns = ["created", "supplier", "purchase", "item code", "item name"];
        if (includeSerials) columns.Add("serial");
        columns.AddRange(["category", "settlement"]);
        if (includeCosts) columns.Add("refund");
        columns.AddRange(["reason", "notes"]);
        return new ExportTable(
            columns,
            [.. rows.Select(item =>
            {
                List<ExportCell> cells =
                [
                    ExportCell.Instant(item.CreatedAtUtc, businessZone), ExportCell.Text(item.SellerName), ExportCell.Text(item.PurchaseCode),
                    ExportCell.Text(item.ItemCode), ExportCell.Text(item.ItemName)
                ];
                if (includeSerials) cells.Add(ExportCell.Text(item.SerialNumber));
                cells.AddRange([ExportCell.Text(item.Category), ExportCell.Text(item.Settlement)]);
                if (includeCosts) cells.Add(ExportCell.Number(item.RefundAmount));
                cells.AddRange([ExportCell.Text(item.Reason), ExportCell.Text(item.Notes)]);
                return (IReadOnlyList<ExportCell>)cells;
            })]);
    }
}
