namespace HardwareStore.Modules.Retail;

internal static class PosSupplierSelection
{
    public static async Task<PosSupplierBuyer?> ResolveAsync(PosSaleRequest request,
        Func<Guid, long, CancellationToken, Task<PosSupplierBuyer>>? resolve, CancellationToken cancellationToken)
    {
        if (request.SupplierId is null && request.SupplierRowVersion is null)
            return null;
        if (request.SupplierId is not Guid id || id == Guid.Empty || request.SupplierRowVersion is not > 0)
            throw new RetailException(400, "Choose the supplier again before continuing the sale.");
        if (resolve is null)
            throw new RetailException(403, "This sale cannot use a supplier as its buyer.");
        return await resolve(id, request.SupplierRowVersion.Value, cancellationToken);
    }

    public static OrderCustomer? CustomerOf(PosSaleRequest request, PosSupplierBuyer? supplier) =>
        supplier is null ? request.Customer : new OrderCustomer(supplier.Name, supplier.Phone, request.Customer?.PhoneHasWhatsApp ?? false);
}
