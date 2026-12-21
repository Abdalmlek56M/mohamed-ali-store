using HardwareStore.Common.Infrastructure.Export;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private static async Task<Ok<IReadOnlyList<StocktakeSummaryView>>> ListStocktakesAsync(HttpContext context, StocktakeService stocktakes, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await stocktakes.ListAsync(ct));
    }

    private static async Task<Ok<StocktakeSummaryView>> CreateStocktakeAsync(StocktakeCreateRequest request, HttpContext context, StocktakeService stocktakes, CancellationToken ct) =>
        TypedResults.Ok(await stocktakes.CreateAsync(request, context.RequireUserId(), ct));

    private static async Task<Ok<StocktakeDetailView>> GetStocktakeDetailAsync(Guid id, HttpContext context, StocktakeService stocktakes, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await stocktakes.GetDetailAsync(id, context.HasPermission("Inventory.ViewCosts"), context.HasPermission("Inventory.ViewSerials"), ct));
    }

    private static async Task<Ok<StocktakeScanResult>> ScanStocktakeAsync(Guid id, StocktakeScanRequest request, HttpContext context, StocktakeService stocktakes, CancellationToken ct) =>
        TypedResults.Ok(await stocktakes.ScanAsync(id, request, context.RequireUserId(), context.HasPermission("Inventory.ViewSerials"), ct));

    private static async Task<NoContent> RemoveStocktakeScanAsync(Guid id, Guid scanId, StocktakeService stocktakes, CancellationToken ct)
    {
        await stocktakes.RemoveScanAsync(id, scanId, ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<StocktakeSummaryView>> CompleteStocktakeAsync(Guid id, StocktakeCompleteRequest request, HttpContext context, StocktakeService stocktakes, CancellationToken ct) =>
        TypedResults.Ok(await stocktakes.CompleteAsync(id, request, context.RequireUserId(), ct));

    private static async Task<Ok<StocktakeSummaryView>> CancelStocktakeAsync(Guid id, PurchaseVersionRequest request, StocktakeService stocktakes, CancellationToken ct) =>
        TypedResults.Ok(await stocktakes.CancelAsync(id, request.RowVersion, ct));

    private static async Task<FileContentHttpResult> ExportStocktakeAsync(Guid id, HttpContext context, StocktakeService stocktakes,
        ExportRunner runner, TimeProvider timeProvider, CancellationToken ct, string? format = "xlsx")
    {
        context.Response.Headers.CacheControl = "no-store";
        var parsedFormat = ExportFiles.ParseFormat(format);
        var (code, table) = await stocktakes.ExportAsync(id, context.HasPermission("Inventory.ViewCosts"), context.HasPermission("Inventory.ViewSerials"), ct);
        var file = ExportFiles.Write(table, parsedFormat, $"stocktake-{code}", timeProvider.GetUtcNow());
        await runner.AuditStocktakeAsync(context.RequireUserId(), id, file.Extension, table.Rows.Count, ct);
        return TypedResults.File(file.Content, file.ContentType, $"mas-stocktake-{code}.{file.Extension}");
    }
}
