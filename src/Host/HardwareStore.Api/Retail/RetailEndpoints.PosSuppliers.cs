using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private static async Task<Ok<PagedResult<PosSupplierView>>> SearchPosSuppliersAsync(HttpContext context, SellerService sellers,
        CancellationToken ct, string? search = null, int page = 1)
    {
        context.Response.Headers.CacheControl = "no-store";
        RequirePosSupplierAccess(context);
        var query = PosCustomerQuery.Parse(search);
        var source = await sellers.SearchLinkedSaleContactsAsync(query.PhoneDigits, query.NamePattern,
            PageRequest.Of(Math.Min(page, int.MaxValue / PosCustomerQuery.MaxResults), PosCustomerQuery.MaxResults), ct);
        var items = source.Items.Select(item => new PosSupplierView(item.Id, item.Name, item.Phone, item.RowVersion)).ToList();
        return TypedResults.Ok(new PagedResult<PosSupplierView>(items, source.Page, source.PageSize, source.Total));
    }

    private static void RequirePosSupplierAccess(HttpContext context)
    {
        if (!context.HasPermission("Sales.CreatePOS") || !context.HasPermission("Sales.ViewCustomerContact")
            || !context.HasPermission("Sales.SelectPosSupplier"))
            throw new RetailException(403, "This sale cannot use a supplier as its buyer.");
    }

    private static Func<Guid, long, CancellationToken, Task<PosSupplierBuyer>>? PosSupplierResolver(
        PosSaleRequest request, HttpContext context, SellerService sellers, PersonSupplierLinkService people)
    {
        if (request.SupplierId is null && request.SupplierRowVersion is null) return null;
        RequirePosSupplierAccess(context);
        return async (id, version, ct) =>
        {
            var seller = await sellers.GetForLinkScanAsync(id, ct);
            if (seller?.PersonId is not Guid personId || seller.RowVersion != version)
                throw PosSupplierSelectionChanged();
            var person = await people.GetActiveSalePersonAsync(personId, ct);
            var phone = OrderRules.TryPhone(seller.Phone);
            if (person is null || phone is null) throw PosSupplierSelectionChanged();
            return new PosSupplierBuyer(seller.Id, person.Id, person.ActiveAccountId, seller.Name, phone);
        };
    }

    private static RetailException PosSupplierSelectionChanged() =>
        new(409, "The supplier selection changed. Search for the supplier again.",
            extensions: new Dictionary<string, object?> { ["code"] = "POS_SUPPLIER_SELECTION_CHANGED" });
}
