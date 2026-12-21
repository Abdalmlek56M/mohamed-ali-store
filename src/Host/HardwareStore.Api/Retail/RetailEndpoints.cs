using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;

/// <summary>
/// Retail HTTP API. Routes and permissions are listed here; handlers live in one partial file per area
/// (inventory, assemblies, sales, partners, financials, money). Business errors are <c>RetailException</c>s
/// mapped once by <c>ProblemDetailsExceptionHandler</c>, so handlers do not catch them.
/// </summary>
public static partial class RetailEndpoints
{
    private const string ReceiveGoods = "Purchasing.ReceiveGoods";
    /// <summary>Coupons sit with offers: the store settings permission.</summary>
    private const string CouponPermission = "System.StoreSettings";

    public static IEndpointRouteBuilder MapRetailEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var admin = endpoints.MapGroup("/api/v1/admin/retail");
        admin.MapGet("/units", ListUnitsAsync).RequirePermission("Inventory.View");
        admin.MapGet("/stock-items", ListStockItemsAsync).RequirePermission("Inventory.View");
        admin.MapGet("/stock-items/{id:guid}", GetStockItemAsync).RequirePermission("Inventory.View");
        admin.MapPut("/stock-items/{id:guid}", UpdateStockItemAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/stock-items/{id:guid}/restock", RestockStockItemAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/stock-items/visibility", SetStockVisibilityAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/stock-items/{id:guid}/photos", AddStockItemPhotoAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapDelete("/stock-items/{id:guid}/photos", RemoveStockItemPhotoAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPut("/stock-items/{id:guid}/photos/order", ReorderStockItemPhotosAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPut("/stock-items/{id:guid}/photos/meta", UpdateStockItemPhotoMetaAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapGet("/stock-import/template", GetStockImportTemplateAsync).RequirePermission(ReceiveGoods)
            .Produces<Stream>(StatusCodes.Status200OK, XlsxContentType);
        admin.MapPost("/stock-import", ImportStockAsync).RequirePermission(ReceiveGoods);
        admin.MapGet("/stocktakes", ListStocktakesAsync).RequirePermission("Inventory.View");
        admin.MapPost("/stocktakes", CreateStocktakeAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapGet("/stocktakes/{id:guid}", GetStocktakeDetailAsync).RequirePermission("Inventory.View");
        admin.MapPost("/stocktakes/{id:guid}/scan", ScanStocktakeAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapDelete("/stocktakes/{id:guid}/scans/{scanId:guid}", RemoveStocktakeScanAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/stocktakes/{id:guid}/complete", CompleteStocktakeAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/stocktakes/{id:guid}/cancel", CancelStocktakeAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapGet("/stocktakes/{id:guid}/export", ExportStocktakeAsync)
            .RequirePermission("Inventory.View")
            .Produces<Stream>(StatusCodes.Status200OK, "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/xml");
        admin.MapGet("/models/suggest", SuggestModelsAsync).RequirePermission("Inventory.View");
        admin.MapGet("/assemblies", ListAssembliesAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapGet("/assemblies/{id:guid}", GetAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies", CreateAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/copies", CopyAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}", UpdateAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}/allocations", SetAllocationsAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/publish", PublishAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/unpublish", UnpublishAssemblyAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/disassemble", DisassembleAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/parts", AddAssemblyPartAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/parts/new", AddNewAssemblyPartAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}/planned-parts", SetPlannedAssemblyPartsAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}/parts/{unitId:guid}", UpdateAssemblyPartAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/parts/{unitId:guid}/remove", RemoveAssemblyPartAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/parts/{unitId:guid}/replace", ReplaceAssemblyPartAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPost("/assemblies/{id:guid}/photos", AddAssemblyPhotoAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapDelete("/assemblies/{id:guid}/photos", RemoveAssemblyPhotoAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}/photos/order", ReorderAssemblyPhotosAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapPut("/assemblies/{id:guid}/photos/meta", UpdateAssemblyPhotoMetaAsync).RequirePermission("Catalog.ManageProducts");
        admin.MapGet("/orders", ListOrdersAsync).RequirePermission("Sales.ViewOrders");
        admin.MapGet("/orders/{id:guid}", GetOrderDetailAsync).RequirePermission("Sales.ViewOrders");
        admin.MapPost("/pos/preview", PreviewPosSaleAsync).RequirePermission("Sales.CreatePOS");
        admin.MapPost("/pos/sales", CreatePosSaleAsync).RequirePermission("Sales.CreatePOS");
        admin.MapGet("/pos/customers", SearchPosCustomersAsync).RequirePermission("Sales.CreatePOS");
        admin.MapGet("/pos/suppliers", SearchPosSuppliersAsync).RequirePermission("Sales.CreatePOS")
            .RequirePermission("Sales.ViewCustomerContact").RequirePermission("Sales.SelectPosSupplier");
        admin.MapPost("/orders/{id:guid}/status", UpdateStatusAsync).RequireAuthorization();
        admin.MapPost("/orders/{id:guid}/complete", CompleteOrderAsync).RequirePermission("Sales.CompleteOrder");
        admin.MapPost("/orders/{id:guid}/payment", UpdatePaymentAsync).RequirePermission("Finance.VerifyPayment");
        admin.MapPost("/orders/{id:guid}/payment/waive", WaivePaymentAsync).RequireOwner().RequireStepUp();
        admin.MapPost("/orders/{id:guid}/deposit/waive", WaiveDepositAsync).RequireOwner().RequireStepUp();
        admin.MapPost("/orders/{id:guid}/payments", AddPaymentAsync).RequireAuthorization()
            .WithDescription("Permission: `Finance.VerifyPayment` or `Sales.CollectPickupCash` (Pickup + Cash only).");
        admin.MapGet("/orders/pickup-cash-accounts", ListPickupCashAccountsAsync).RequireAuthorization()
            .WithDescription("Permission: `Sales.CollectPickupCash`, `Finance.VerifyPayment`, or `Finance.ViewVaults`.");
        admin.MapPost("/orders/{id:guid}/pre-delivery-refund", PreDeliveryRefundAsync)
            .RequirePermission("Finance.Disburse").RequirePermission("Finance.ViewVaults").RequireStepUp();
        admin.MapPut("/orders/{id:guid}/shipping", SetShippingAsync).RequirePermission("Sales.ApproveOrder");
        admin.MapPut("/orders/{id:guid}/reservation", SetReservationAsync).RequirePermission("Sales.ApproveOrder");
        admin.MapPost("/orders/{id:guid}/unreachable", MarkCustomerUnreachableAsync).RequirePermission("Sales.ApproveOrder");
        admin.MapPut("/orders/{id:guid}/customer-contact", UpdateCustomerContactAsync)
            .RequirePermission("Sales.ApproveOrder")
            .RequirePermission("Sales.ViewCustomerContact");
        admin.MapGet("/orders/{id:guid}/transfer-receipt", GetOrderTransferReceiptAsync).RequireAuthorization()
            .Produces<Stream>(StatusCodes.Status200OK, "image/webp");
        admin.MapPost("/orders/{id:guid}/transfer-receipt/review", ReviewOrderTransferReceiptAsync).RequireAuthorization();
        admin.MapGet("/coupons", ListCouponsAsync).RequirePermission(CouponPermission);
        admin.MapPost("/coupons", CreateCouponAsync).RequirePermission(CouponPermission);
        admin.MapPut("/coupons/{id:guid}", UpdateCouponAsync).RequirePermission(CouponPermission);
        admin.MapDelete("/coupons/{id:guid}", DeleteCouponAsync).RequirePermission(CouponPermission);
        admin.MapGet("/blacklist", ListBlacklistAsync).RequirePermission("Sales.ViewCustomerContact");
        admin.MapPost("/blacklist", AddBlacklistAsync).RequirePermission("Sales.ApproveOrder");
        admin.MapDelete("/blacklist/{id:guid}", RemoveBlacklistAsync).RequirePermission("Sales.ApproveOrder");
        admin.MapGet("/returns", ListReturnsAsync).RequirePermission("Sales.ViewOrders");
        admin.MapGet("/returns/stock-review", ListReturnStockReviewAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapGet("/returns/{id:guid}/relist-options", GetReturnRelistOptionsAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/returns/{id:guid}/relist", RelistReturnAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapGet("/returns/lookup", LookupReturnUnitsAsync).RequireAuthorization();
        admin.MapPost("/returns", CreateReturnAsync).RequirePermission("Sales.ProcessReturn");
        admin.MapPost("/returns/manual", CreateManualReturnAsync).RequireAuthorization();
        admin.MapPost("/returns/{id:guid}/inspect", InspectReturnAsync).RequirePermission("Sales.ProcessReturn");
        admin.MapPost("/returns/{id:guid}/reject", RejectReturnAsync).RequirePermission("Sales.ProcessReturn");
        admin.MapGet("/supplier-returns", ListSupplierReturnsAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/supplier-returns/paged", ListSupplierReturnsPagedAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/supplier-returns/units", ListSupplierReturnUnitsAsync).RequirePermission("Purchasing.View");
        admin.MapPost("/supplier-returns", CreateSupplierReturnAsync).RequireAuthorization();
        admin.MapGet("/warranties", ListWarrantiesAsync).RequirePermission("Sales.ViewOrders");
        admin.MapGet("/orders/{id:guid}/invoice", GetOrderInvoiceAsync).RequirePermission("Sales.ViewOrders");
        admin.MapGet("/invoices", ListInvoicesAsync).RequirePermission("Sales.ViewOrders");
        admin.MapPost("/warranties/{id:guid}/void", VoidWarrantyAsync).RequirePermission("Sales.ProcessReturn");
        admin.MapPost("/warranties/{id:guid}/extend", ExtendWarrantyAsync).RequirePermission("Sales.ProcessReturn");
        admin.MapGet("/partner/earnings", ListEarningsAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/expenses", ListExpensesAsync).RequirePermission("Finance.ViewReports");
        admin.MapPost("/expenses", CreateExpenseAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapPut("/expenses/{id:guid}/receipt", SetExpenseReceiptAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapGet("/expenses/{id:guid}/receipt", GetExpenseReceiptAsync).RequirePermission("Finance.ViewReports")
            .Produces<Stream>(StatusCodes.Status200OK, "image/webp");
        admin.MapGet("/expenses/summary", ExpenseSummaryAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/expense-types", ListExpenseTypesAsync).RequirePermission("Finance.ViewReports");
        admin.MapPost("/expense-types", CreateExpenseTypeAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapPut("/expense-types/{id:guid}", UpdateExpenseTypeAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapGet("/recurring-expenses", ListRecurringExpensesAsync).RequirePermission("Finance.ViewReports");
        admin.MapPost("/recurring-expenses", CreateRecurringExpenseAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapPut("/recurring-expenses/{id:guid}", UpdateRecurringExpenseAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapGet("/payroll", ListPayrollRosterAsync).RequirePermission("Finance.ViewReports");
        admin.MapPut("/payroll/{userId:guid}", UpsertStaffSalaryAsync).RequirePermission("Finance.ManageExpenses");
        admin.MapPost("/payroll/{userId:guid}/pay", PayStaffSalaryAsync).RequirePermission("Finance.ManageExpenses")
            .RequirePermission("Finance.Disburse").RequirePermission("Finance.ViewVaults").RequireStepUp();
        admin.MapGet("/payroll/{userId:guid}/payments", ListStaffPayrollPaymentsAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/money/accounts", ListMoneyAccountsAsync).RequirePermission("Finance.ViewVaults");
        admin.MapGet("/money/accounts/{id:guid}/movements", ListMoneyMovementsAsync).RequirePermission("Finance.ViewVaults");
        admin.MapPost("/money/accounts", CreateMoneyAccountAsync).RequirePermission("Finance.Disburse");
        admin.MapPut("/money/accounts/{id:guid}", UpdateMoneyAccountAsync).RequirePermission("Finance.Disburse");
        admin.MapDelete("/money/accounts/{id:guid}", DeleteMoneyAccountAsync).RequirePermission("Finance.Disburse").RequireStepUp();
        admin.MapPost("/money/transfers", TransferMoneyAsync).RequirePermission("Finance.Disburse").RequireStepUp();
        admin.MapGet("/reports/business", BusinessReportAsync).RequirePermission("Finance.ViewReports").RequirePermission("Inventory.ViewCosts");
        admin.MapGet("/partner/adjustments", ListAdjustmentsAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners", ListPartnersAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners/{id:guid}", GetPartnerAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners/{id:guid}/capital", ListPartnerCapitalAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners/{id:guid}/statement", PartnerStatementAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners/{id:guid}/payouts", ListPartnerPayoutsAsync).RequirePermission("Finance.ViewReports");
        admin.MapGet("/partners/{id:guid}/return-settlements", ListPartnerReturnSettlementsAsync).RequirePermission("Finance.ViewReports");
        admin.MapPost("/partners", CreatePartnerAsync).RequirePermission("Finance.ManagePartnerAgreements");
        admin.MapPut("/partners/{id:guid}", UpdatePartnerAsync).RequirePermission("Finance.ManagePartnerAgreements");
        admin.MapPost("/partners/{id:guid}/capital", AddPartnerCapitalAsync).RequirePermission("Finance.ManagePartnerAgreements").RequireStepUp();
        admin.MapPost("/partners/month-close", CloseMonthAsync).RequirePermission("Finance.ManagePartnerAgreements").RequireStepUp();
        admin.MapPut("/units/{id:guid}/partner", AssignUnitPartnerAsync).RequirePermission("Finance.ManagePartnerAgreements");
        admin.MapPut("/units/{id:guid}/stock-value", SetUnitStockValueAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPut("/units/{id:guid}/serial", SetUnitSerialAsync).RequirePermission("Inventory.StockAdjust");
        admin.MapPost("/partners/{id:guid}/payouts", PayoutPartnerAsync).RequirePermission("Finance.PostPartnerSettlements").RequireStepUp();
        admin.MapGet("/commissions/beneficiaries", ListCommissionBeneficiariesAsync).RequireAuthorization();
        admin.MapPost("/commissions/beneficiaries", CreateCommissionBeneficiaryAsync).RequireAuthorization();
        admin.MapPut("/commissions/beneficiaries/{id:guid}", UpdateCommissionBeneficiaryAsync).RequireAuthorization();
        admin.MapGet("/commissions/agreements", ListCommissionAgreementsAsync).RequireAuthorization();
        admin.MapGet("/commissions/agreements/paged", ListCommissionAgreementsPagedAsync).RequireAuthorization();
        admin.MapPost("/commissions/agreements/preview", PreviewCommissionAgreementsAsync).RequireAuthorization();
        admin.MapPost("/commissions/agreements", CreateCommissionAgreementAsync).RequireAuthorization();
        admin.MapPost("/commissions/agreements/{id:guid}/cancel", CancelCommissionAgreementAsync).RequireAuthorization();
        admin.MapGet("/commissions/beneficiaries/{id:guid}/statement", GetCommissionBeneficiaryStatementAsync).RequireAuthorization();
        admin.MapGet("/commissions/beneficiaries/{id:guid}/entries", ListCommissionBeneficiaryEntriesPagedAsync).RequireAuthorization();
        admin.MapGet("/commissions/beneficiaries/{id:guid}/payouts", ListCommissionBeneficiaryPayoutsPagedAsync).RequireAuthorization();
        admin.MapPost("/commissions/beneficiaries/{id:guid}/entries/{entryId:guid}/recoveries", RecoverCommissionAsync)
            .RequirePermission("Finance.VerifyPayment").RequirePermission("Finance.ViewVaults").RequireStepUp();
        admin.MapPost("/commissions/beneficiaries/{id:guid}/payouts", PayoutCommissionBeneficiaryAsync).RequirePermission("Finance.Disburse");

        endpoints.MapGet("/api/v1/store/item-slugs", async (StoreItemService items, string? after, CancellationToken ct) =>
            TypedResults.Ok(await items.ListPublishedSlugsAsync(after, ct))).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapGet("/api/v1/store/items", ListStoreItemsAsync).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapGet("/api/v1/store/items/cards", GetStoreItemCardsAsync).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapGet("/api/v1/store/items/{key}", GetStoreItemAsync).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapGet("/api/v1/store/assemblies", ListPublishedAssembliesAsync).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapGet("/api/v1/store/assemblies/{code}", GetPublishedAssemblyAsync).AllowAnonymous().CacheOutput("public-catalog");
        endpoints.MapPost("/api/v1/orders", CreateCustomerOrderAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.Checkout);
        endpoints.MapGet("/api/v1/track/{token}", GetTrackingAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.OrderTracking);
        endpoints.MapPost("/api/v1/track/{token}/rating", RateOrderAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.OrderTracking);
        endpoints.MapPost("/api/v1/track/{token}/transfer-receipt", UploadOrderTransferReceiptAsync).AllowAnonymous().DisableAntiforgery()
            .RequireRateLimiting(IdentityRateLimitPolicies.Checkout);
        endpoints.MapGet("/api/v1/orders/mine", ListMyOrdersAsync).RequireAuthorization();
        endpoints.MapGet("/api/v1/orders/mine/coupons", ListMyCouponUsesAsync).RequireAuthorization();
        endpoints.MapGet("/api/v1/orders/mine/{id:guid}", GetMyOrderAsync).RequireAuthorization();
        endpoints.MapPost("/api/v1/orders/mine/{id:guid}/cancel", CancelMyOrderAsync).RequireAuthorization().RequireRateLimiting(IdentityRateLimitPolicies.Checkout);
        endpoints.MapGet("/api/v1/warranty/lookup", LookupWarrantyAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.WarrantyLookup);
        endpoints.MapGet("/api/v1/warranties/mine", ListMyWarrantiesAsync).RequireAuthorization();
        endpoints.MapGet("/api/v1/invoices/mine", ListMyInvoicesAsync).RequireAuthorization();
        endpoints.MapGet("/api/v1/invoices/{token}", GetInvoiceByTokenAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.OrderTracking);
        endpoints.MapPost("/api/v1/store/coupons/check", CheckCouponAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.CouponCheck);
        endpoints.MapPost("/api/v1/store/cart/evaluate", EvaluateCartAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.BuilderCompute);
        endpoints.MapPost("/api/v1/store/quote", QuoteAsync).AllowAnonymous().RequireRateLimiting(IdentityRateLimitPolicies.OrderTracking);
        endpoints.MapGet("/api/v1/admin/dashboard", GetDashboardAsync).RequirePermission("Finance.ViewReports");
        return endpoints;
    }
}

public sealed record RetailVersionRequest(long RowVersion);
