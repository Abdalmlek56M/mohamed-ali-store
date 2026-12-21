namespace HardwareStore.Modules.Retail;

public sealed record ReturnStockReviewEntry(Guid ReturnId, long RowVersion, Guid UnitId, string ModelName,
    string SourceStockItemCode, string InspectionCondition, DateTimeOffset InspectedAtUtc);

public sealed record ReturnRelistTemplate(Guid Id, string Code, string Condition, string ModelName, long RowVersion, decimal Price);

public sealed record ReturnRelistOptions(Guid ReturnId, long RowVersion, ReturnRelistTemplate Original,
    IReadOnlyList<ReturnRelistTemplate> Matches);

public sealed record ReturnRelistRequest(long RowVersion, Guid TemplateStockItemId, long TemplateRowVersion, decimal Price);

public sealed record ReturnRelistResult(Guid ReturnId, Guid UnitId, Guid StockItemId, string StockItemCode, decimal Price);
