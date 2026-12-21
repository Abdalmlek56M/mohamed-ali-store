namespace HardwareStore.Modules.Retail;

internal static class ReturnRules
{
    public static decimal RemainingPaid(decimal paid, decimal refunded) => Math.Max(0m, paid - refunded);

    public static decimal MaxRefund(decimal revenue, decimal discount, decimal paid, decimal refunded, decimal reserved) =>
        Math.Min(Math.Max(0m, revenue - discount), Math.Max(0m, RemainingPaid(paid, refunded) - reserved));

    public static decimal ValidateRelistPrice(decimal price)
    {
        if (price <= 0m || price > 9_999_999_999_999_999.99m || decimal.Round(price, 2) != price)
            throw new RetailException(400, "Enter a positive selling price with at most two decimal places.");
        return price;
    }

    public static string InspectedUnitStatus(string stockCondition, string inspectionCondition) => inspectionCondition switch
    {
        "Scrap" => UnitStatus.Scrapped,
        "Used" or "Open Box" when stockCondition == StockCondition.New => UnitStatus.AwaitingStockReview,
        _ => UnitStatus.Available
    };
}
