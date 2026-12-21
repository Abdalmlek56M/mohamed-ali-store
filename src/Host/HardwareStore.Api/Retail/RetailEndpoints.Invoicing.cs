using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    /// <summary>Public invoice page (/i/{token}): the customer's own document, opened by an unguessable link.</summary>
    private static async Task<Ok<InvoiceDocument>> GetInvoiceByTokenAsync(string token, HttpContext context, InvoiceService invoices, StoreSettingsService settings,
        TaxonomyService taxonomy, OrderLinks links, IWarrantyPolicy warranty, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(InvoiceDocuments.Build(await invoices.GetByTokenAsync(token, ct), await settings.GetAdminAsync(ct), links,
            await InvoiceDocuments.CategoryNamesAsync(taxonomy, ct), await warranty.IsEnabledAsync(ct)));
    }

    private static async Task<Ok<IReadOnlyList<InvoiceSummaryView>>> ListMyInvoicesAsync(HttpContext context, InvoiceService invoices, CancellationToken ct)
    {
        var accountId = context.RequireUserId();
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await invoices.ListMineAsync(accountId, includeAccessToken: true, cancellationToken: ct));
    }

    /// <summary>Staff view of an order's invoice: phone masked, address and serials hidden without the matching permissions.</summary>
    private static async Task<Ok<InvoiceDocument>> GetOrderInvoiceAsync(Guid id, HttpContext context, InvoiceService invoices, StoreSettingsService settings,
        TaxonomyService taxonomy, OrderLinks links, IWarrantyPolicy warranty, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(InvoiceDocuments.Build(await invoices.GetForOrderAsync(id, ct), await settings.GetAdminAsync(ct), links,
            await InvoiceDocuments.CategoryNamesAsync(taxonomy, ct), await warranty.IsEnabledAsync(ct),
            context.HasPermission("Sales.ViewCustomerContact"), context.HasPermission("Inventory.ViewSerials")));
    }

    private static async Task<Ok<PagedResult<InvoiceSummaryView>>> ListInvoicesAsync(HttpContext context, InvoiceService invoices, CancellationToken ct, string? q = null, int page = 1)
    {
        context.Response.Headers.CacheControl = "no-store";
        var exposeToken = context.HasPermission("Sales.ViewCustomerContact") && context.HasPermission("Inventory.ViewSerials");
        return TypedResults.Ok(await invoices.ListAdminAsync(q, page, exposeToken, ct));
    }

    /// <summary>Shareable price quote: no invoice number and no customer data. Uses live price options and active offers like online checkout.</summary>
    private static async Task<Ok<QuoteDocument>> QuoteAsync(QuoteRequest request, HttpContext context, QuoteService quotes, StoreSettingsService settings,
        BuilderCatalogLoader builderCatalogs, IPriceOptionSource priceOptions, OfferService offers, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        var activeOffers = await offers.GetActiveOfferMapAsync(ct);
        static AppliedOfferSnapshot? ToSnapshot(ActiveOfferMatch? match) =>
            match is null ? null : new AppliedOfferSnapshot(match.OfferId, match.TitleAr, match.TitleEn, match.OfferPrice, match.EndsAtUtc, match.AllowBelowCost, match.ApprovedUnitIds, match.ApprovedUnitMaxCosts);
        var liveOptions = priceOptions is CatalogPriceOptionSource live ? await live.LoadFreshAsync(ct) : await priceOptions.LoadAsync(ct);
        var quote = await quotes.QuoteAsync(request, await builderCatalogs.BuildPriceRuleForAsync(request.Items, ct), ct,
            liveOptions,
            offerForStockItem: (stockItemId, productId) => ToSnapshot(activeOffers.FindStockItem(stockItemId, productId)),
            offerForAssembly: assemblyId => ToSnapshot(activeOffers.FindAssembly(assemblyId)));
        return TypedResults.Ok(new QuoteDocument(quote, InvoiceDocuments.Branding(await settings.GetAdminAsync(ct))));
    }
}
