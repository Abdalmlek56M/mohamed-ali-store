namespace HardwareStore.Modules.Retail;

/// <summary>Pure business-report math and date attribution rules (no database).</summary>
public static class BusinessReportRules
{
    public const string CompletedEventType = "Status:Completed";
    public const string DeliveredEventType = "Status:Delivered";

    public sealed record InspectedReturnImpact(decimal RefundAmount, decimal RestockedCostAmount);

    /// <summary>
    /// Stable business timestamp for a completed order: its completion event time if recorded,
    /// else its delivery event time, else CreatedAtUtc. Never uses mutable UpdatedAtUtc.
    /// </summary>
    public static DateTimeOffset OrderBusinessTimeUtc(StoreOrder order)
    {
        var completed = order.Events
            .Where(e => e.EventType == CompletedEventType)
            .OrderByDescending(e => e.CreatedAtUtc)
            .FirstOrDefault();
        if (completed is not null) return completed.CreatedAtUtc;

        var delivered = order.Events
            .Where(e => e.EventType == DeliveredEventType)
            .OrderByDescending(e => e.CreatedAtUtc)
            .FirstOrDefault();
        if (delivered is not null) return delivered.CreatedAtUtc;

        return order.CreatedAtUtc;
    }

    public static bool IsOrderInPeriod(StoreOrder order, DateTimeOffset fromUtc, DateTimeOffset toUtc)
    {
        var time = OrderBusinessTimeUtc(order);
        return time >= fromUtc && time < toUtc;
    }

    /// <summary>True when a return inspection puts the unit back into Available stock (New, Used, Open Box); Scrap is not restocked.</summary>
    public static bool IsRestockedCondition(string? inspectionCondition) =>
        !string.IsNullOrWhiteSpace(inspectionCondition) &&
        !string.Equals(inspectionCondition.Trim(), "Scrap", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Computes the report impact of an inspected return: refund always reduces net revenue,
    /// while restocked units credit back their sold cost so only Scrap loses the unit cost.
    /// </summary>
    public static InspectedReturnImpact ComputeReturnImpact(OrderReturn orderReturn, decimal? soldUnitCost)
    {
        if (orderReturn.Status != ReturnStatus.Inspected)
            return new InspectedReturnImpact(0m, 0m);
        var refund = decimal.Round(orderReturn.RefundAmount, 2);
        var restockedCost = orderReturn.UnitId is not null && IsRestockedCondition(orderReturn.InspectionCondition)
            ? decimal.Round(soldUnitCost ?? 0m, 2)
            : 0m;
        return new InspectedReturnImpact(refund, restockedCost);
    }

    public static BusinessReportView Summarize(
        DateOnly from,
        DateOnly to,
        IReadOnlyList<StoreOrder> orders,
        IReadOnlyList<InspectedReturnImpact> inspectedReturns,
        IReadOnlyList<RetailExpense> expenses,
        IReadOnlyList<PartnerEarning> earnings,
        IReadOnlyList<PartnerSettlement> settlements,
        IReadOnlyList<PartnerAdjustment> openAdjustments)
    {
        var gross = decimal.Round(orders.Sum(order => order.PaymentStatus == PaymentStatus.Waived ? 0m : order.Total), 2);
        var discounts = decimal.Round(orders.Sum(order => order.PaymentStatus == PaymentStatus.Waived ? 0m : order.Items.Sum(item => item.DiscountAmount)), 2);
        var refunds = decimal.Round(inspectedReturns.Sum(item => item.RefundAmount), 2);
        var soldCogs = orders.SelectMany(order => order.Items).SelectMany(item => item.Components).Sum(item => item.CostAmount);
        var restockedCost = inspectedReturns.Sum(item => item.RestockedCostAmount);
        var cogs = decimal.Round(soldCogs - restockedCost, 2);
        var itemDirect = decimal.Round(orders.SelectMany(order => order.Items).Sum(item => item.DirectExpenseAmount), 2);
        var netItem = decimal.Round(
            orders.Sum(order => order.PaymentStatus == PaymentStatus.Waived
                ? order.Items.SelectMany(item => item.Components).Sum(component => -component.CostAmount - component.DirectExpenseAmount)
                : order.Items.SelectMany(item => item.Components).Sum(component => component.NetProfit))
            - refunds + restockedCost, 2);
        var additionalDirect = decimal.Round(expenses.Where(item => item.Classification == ExpenseClassification.Direct).Sum(item => item.Amount), 2);
        var overhead = decimal.Round(expenses.Where(item => item.Classification == ExpenseClassification.GeneralOverhead).Sum(item => item.Amount), 2);
        var storeNet = decimal.Round(netItem - additionalDirect - overhead, 2);
        var accrued = decimal.Round(earnings.Where(item => item.Status != EarningStatus.Reversed && item.Amount > 0).Sum(item => item.Amount), 2);
        var paid = decimal.Round(settlements.Sum(item => item.Amount), 2);
        var recoverable = Math.Abs(decimal.Round(openAdjustments.Sum(item => item.Amount - item.AppliedAmount), 2));
        return new BusinessReportView(from, to, gross, discounts, refunds, cogs, itemDirect, additionalDirect,
            netItem, overhead, storeNet, accrued, paid, recoverable, orders.Count, inspectedReturns.Count);
    }
}
