using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private const string CommissionViewPurchasing = "Purchasing.View";
    private const string CommissionViewFinance = "Finance.ViewReports";
    private const string CommissionManagePurchasing = "Purchasing.PostBill";
    private const string CommissionManageFinance = "Finance.ManageExpenses";
    private const string CommissionViewCosts = "Inventory.ViewCosts";

    private static void EnsureCanViewCommissions(HttpContext context, string action)
    {
        if (context.HasPermission(CommissionViewPurchasing) || context.HasPermission(CommissionViewFinance)) return;
        throw new ApiProblemException(StatusCodes.Status403Forbidden,
            "Viewing direct item commissions requires Purchasing.View or Finance.ViewReports.",
            extensions: new Dictionary<string, object?>
            {
                ["code"] = "PERMISSION_REQUIRED",
                ["action"] = action,
                ["requiredPermissions"] = new[] { CommissionViewPurchasing, CommissionViewFinance },
                ["missingPermissions"] = new[] { CommissionViewPurchasing, CommissionViewFinance }
            });
    }

    private static void EnsureCanManageCommissions(HttpContext context, string action)
    {
        if (context.HasPermission(CommissionManagePurchasing) || context.HasPermission(CommissionManageFinance)) return;
        throw new ApiProblemException(StatusCodes.Status403Forbidden,
            "Managing direct item commissions requires Purchasing.PostBill or Finance.ManageExpenses.",
            extensions: new Dictionary<string, object?>
            {
                ["code"] = "PERMISSION_REQUIRED",
                ["action"] = action,
                ["requiredPermissions"] = new[] { CommissionManagePurchasing, CommissionManageFinance },
                ["missingPermissions"] = new[] { CommissionManagePurchasing, CommissionManageFinance }
            });
    }

    private static async Task<Ok<IReadOnlyList<CommissionBeneficiaryView>>> ListCommissionBeneficiariesAsync(HttpContext context,
        CommissionService commissions, CancellationToken ct, bool includeInactive = false)
    {
        EnsureCanViewCommissions(context, "commissions.list_beneficiaries");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await commissions.ListBeneficiariesAsync(includeInactive, ct));
    }

    private static async Task<Created<CommissionBeneficiaryView>> CreateCommissionBeneficiaryAsync(CommissionBeneficiaryRequest request,
        HttpContext context, CommissionService commissions, CancellationToken ct)
    {
        EnsureCanManageCommissions(context, "commissions.create_beneficiary");
        return TypedResults.Created((string?)null, await commissions.CreateBeneficiaryAsync(request, ct));
    }

    private static async Task<Ok<CommissionBeneficiaryView>> UpdateCommissionBeneficiaryAsync(Guid id, CommissionBeneficiaryRequest request,
        HttpContext context, CommissionService commissions, CancellationToken ct)
    {
        EnsureCanManageCommissions(context, "commissions.update_beneficiary");
        return TypedResults.Ok(await commissions.UpdateBeneficiaryAsync(id, request, ct));
    }

    private static async Task<Ok<IReadOnlyList<ItemCommissionAgreementView>>> ListCommissionAgreementsAsync(HttpContext context,
        PurchaseCommissionCoordinator coordinator, CancellationToken ct, Guid? beneficiaryId = null, Guid? purchaseId = null,
        Guid? purchaseLineId = null, Guid? unitId = null, string? status = null)
    {
        EnsureCanViewCommissions(context, "commissions.list_agreements");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coordinator.ListAgreementsAsync(beneficiaryId, purchaseId, purchaseLineId, unitId, status,
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<PagedResult<ItemCommissionAgreementView>>> ListCommissionAgreementsPagedAsync(HttpContext context,
        PurchaseCommissionCoordinator coordinator, CancellationToken ct, Guid? beneficiaryId = null, Guid? purchaseId = null,
        Guid? purchaseLineId = null, Guid? unitId = null, string? status = null, int page = 1, int pageSize = 25)
    {
        EnsureCanViewCommissions(context, "commissions.list_agreements");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coordinator.ListAgreementsPagedAsync(
            new CommissionAgreementQuery(beneficiaryId, purchaseId, purchaseLineId, unitId, status, page, pageSize),
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<CommissionPreviewView>> PreviewCommissionAgreementsAsync(CommissionPreviewRequest request,
        HttpContext context, CommissionService commissions, CancellationToken ct)
    {
        EnsureCanManageCommissions(context, "commissions.preview_agreements");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await commissions.PreviewAsync(request, includeCosts: context.HasPermission(CommissionViewCosts), ct));
    }

    private static async Task<Created<ItemCommissionAgreementView>> CreateCommissionAgreementAsync(ItemCommissionAgreementRequest request,
        HttpContext context, PurchaseCommissionCoordinator coordinator, CancellationToken ct)
    {
        EnsureCanManageCommissions(context, "commissions.create_agreement");
        return TypedResults.Created((string?)null, await coordinator.CreateAgreementAsync(request, context.RequireUserId(),
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<ItemCommissionAgreementView>> CancelCommissionAgreementAsync(Guid id, CommissionCancelAgreementRequest request,
        HttpContext context, PurchaseCommissionCoordinator coordinator, CancellationToken ct)
    {
        EnsureCanManageCommissions(context, "commissions.cancel_agreement");
        return TypedResults.Ok(await coordinator.CancelAgreementAsync(id, request, context.RequireUserId(),
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<CommissionStatementView>> GetCommissionBeneficiaryStatementAsync(Guid id, HttpContext context,
        PurchaseCommissionCoordinator coordinator, CancellationToken ct, Guid? agreementId = null, Guid? unitId = null,
        DateOnly? from = null, DateOnly? to = null, string? status = null,
        int entriesPage = 1, int entriesPageSize = 50, int payoutsPage = 1, int payoutsPageSize = 50)
    {
        EnsureCanViewCommissions(context, "commissions.beneficiary_statement");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coordinator.GetStatementAsync(
            id, new CommissionStatementQuery(agreementId, unitId, from, to, status, entriesPage, entriesPageSize, payoutsPage, payoutsPageSize),
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<PagedResult<CommissionLedgerEntryView>>> ListCommissionBeneficiaryEntriesPagedAsync(Guid id,
        HttpContext context, PurchaseCommissionCoordinator coordinator, CancellationToken ct, Guid? agreementId = null,
        Guid? unitId = null, DateOnly? from = null, DateOnly? to = null, string? status = null, int page = 1, int pageSize = 50)
    {
        EnsureCanViewCommissions(context, "commissions.beneficiary_statement");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await coordinator.ListEntriesPagedAsync(
            id, new CommissionStatementQuery(agreementId, unitId, from, to, status, EntriesPage: page, EntriesPageSize: pageSize),
            includeCosts: context.HasPermission(CommissionViewCosts), cancellationToken: ct));
    }

    private static async Task<Ok<PagedResult<CommissionPayoutView>>> ListCommissionBeneficiaryPayoutsPagedAsync(Guid id,
        HttpContext context, CommissionService commissions, CancellationToken ct, DateOnly? from = null, DateOnly? to = null,
        int page = 1, int pageSize = 50)
    {
        EnsureCanViewCommissions(context, "commissions.beneficiary_statement");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await commissions.ListBeneficiaryPayoutsPagedAsync(id, from, to, page, pageSize, ct));
    }

    private static async Task<Ok<CommissionRecoveryView>> RecoverCommissionAsync(Guid id, Guid entryId,
        CommissionRecoveryRequest request, HttpContext context, CommissionService commissions, CancellationToken ct)
    {
        EnsureCanViewCommissions(context, "commissions.recover");
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await commissions.RecoverAsync(id, entryId, request, context.RequireUserId(), ct));
    }

    private static async Task<Created<CommissionPayoutView>> PayoutCommissionBeneficiaryAsync(Guid id, CommissionPayoutRequest request,
        HttpContext context, CommissionService commissions, CancellationToken ct) =>
        TypedResults.Created((string?)null, await commissions.PayoutBeneficiaryAsync(id, request, context.RequireUserId(), ct));
}
