using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

/// <summary>
/// Purchasing HTTP API: sellers, DEC-15 seller-person linking, purchases, DEC-12 multi-batch receiving &amp; cancel-remaining,
/// bill posting, and disbursements. Business errors are <c>PurchasingException</c>s mapped once by <c>ProblemDetailsExceptionHandler</c>.
/// </summary>
public static class PurchasingEndpoints
{
    private const string ManageSuppliers = "Purchasing.ManageSuppliers";
    private const string ViewCosts = "Inventory.ViewCosts";
    private const string ViewSerials = "Inventory.ViewSerials";
    private const string PostBill = "Purchasing.PostBill";
    private const string Disburse = "Finance.Disburse";

    public static IEndpointRouteBuilder MapPurchasingEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var admin = endpoints.MapGroup("/api/v1/admin/purchasing");
        admin.MapGet("/sellers", ListSellersAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/sellers/summary", ListSellersSummaryAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/sellers/person-link-candidates", ReviewSellerPersonCandidatesAsync).RequirePermission(ManageSuppliers);
        admin.MapGet("/sellers/{id:guid}", GetSellerAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/sellers/{id:guid}/profile", GetSellerProfileAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/sellers/{id:guid}/credits", GetSellerCreditsAsync).RequirePermission("Purchasing.View");
        admin.MapPost("/sellers", CreateSellerAsync).RequirePermission(ManageSuppliers);
        admin.MapPut("/sellers/{id:guid}", UpdateSellerAsync).RequirePermission(ManageSuppliers);
        admin.MapPost("/sellers/{id:guid}/link-person", LinkSellerPersonAsync).RequirePermission(ManageSuppliers);
        admin.MapPost("/sellers/{id:guid}/unlink-person", UnlinkSellerPersonAsync).RequirePermission(ManageSuppliers);
        admin.MapGet("/purchases", ListPurchasesAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/purchases/owed-summary", GetOwedSummaryAsync).RequirePermission("Purchasing.View");
        admin.MapGet("/purchases/{id:guid}", GetPurchaseAsync).RequirePermission("Purchasing.View");
        admin.MapPost("/purchases", CreatePurchaseAsync).RequirePermission("Purchasing.CreateOrder");
        admin.MapPut("/purchases/{id:guid}", UpdatePurchaseAsync).RequirePermission("Purchasing.CreateOrder");
        admin.MapPost("/purchases/{id:guid}/cancel", CancelPurchaseAsync).RequirePermission("Purchasing.CreateOrder");
        admin.MapPost("/purchases/{id:guid}/cancel-remaining", CancelPurchaseRemainingAsync).RequirePermission("Purchasing.CreateOrder");
        admin.MapPost("/purchases/{id:guid}/receive", ReceivePurchaseAsync)
            .RequirePermission("Purchasing.ReceiveGoods")
            .Accepts<PurchaseReceiveRequest>(isOptional: true, contentType: "application/json");
        admin.MapPost("/purchases/{id:guid}/post-bill", PostPurchaseBillAsync).RequirePermission(PostBill);
        admin.MapPost("/purchases/{id:guid}/apply-credit", ApplyPurchaseCreditAsync).RequirePermission(PostBill);
        admin.MapPost("/purchases/{id:guid}/payments", PayPurchaseAsync).RequirePermission(Disburse);
        return endpoints;
    }

    private static async Task<Ok<IReadOnlyList<SellerView>>> ListSellersAsync(HttpContext context, SellerService sellers, CancellationToken ct,
        string? phone = null, string? q = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await sellers.ListAsync(phone, q, context.HasPermission(ManageSuppliers), ct));
    }

    private static async Task<Ok<SellerPersonLinkCandidatesReport>> ReviewSellerPersonCandidatesAsync(HttpContext context,
        SellerPersonLinkService links, CancellationToken ct, bool includeLinked = false, Guid? sellerId = null,
        int? page = null, int? pageSize = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await links.ReviewCandidatesAsync(includeLinked, ct, sellerId, page, pageSize));
    }

    private static async Task<Ok<SellerPersonLinkResult>> LinkSellerPersonAsync(Guid id, SellerLinkPersonRequest request,
        HttpContext context, SellerPersonLinkService links, CancellationToken ct) =>
        TypedResults.Ok(await links.LinkAsync(id, request, context.RequireUserId(), ct));

    private static async Task<Ok<SellerView>> UnlinkSellerPersonAsync(Guid id, PurchaseVersionRequest request,
        SellerPersonLinkService links, CancellationToken ct) =>
        TypedResults.Ok(await links.UnlinkAsync(id, request.RowVersion, ct));

    private static async Task<Ok<SellerView>> GetSellerAsync(Guid id, HttpContext context, SellerService sellers, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await sellers.GetAsync(id, context.HasPermission(ManageSuppliers), ct));
    }

    private static async Task<Ok<SellerSummaryPage>> ListSellersSummaryAsync(HttpContext context, SellerService sellers, CancellationToken ct,
        string? q = null, string? kind = null, bool owed = false, int page = 1, int pageSize = 25)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await sellers.ListSummaryAsync(new SellerQuery(q, kind, owed, page, pageSize), ct,
            includeCosts: context.HasPermission(ViewCosts)));
    }

    private static async Task<Ok<SellerProfileView>> GetSellerProfileAsync(Guid id, HttpContext context, SellerService sellers,
        SupplierReturnService supplierReturns, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        var canCosts = context.HasPermission(ViewCosts);
        var profile = await sellers.GetProfileAsync(id, context.HasPermission(ManageSuppliers), ct, includeCosts: canCosts);
        var returnTotals = await supplierReturns.GetTotalsAsync(sellerId: id, includeCosts: canCosts, cancellationToken: ct);
        return TypedResults.Ok(profile with { ReturnTotals = returnTotals });
    }

    private static async Task<Ok<SupplierCreditLedgerView>> GetSellerCreditsAsync(Guid id, HttpContext context,
        SupplierCreditService credits, CancellationToken ct, int page = 1, int pageSize = 50)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await credits.GetLedgerAsync(id, context.HasPermission(ViewCosts), ct, page, pageSize));
    }

    private static async Task<Created<SellerView>> CreateSellerAsync(SellerRequest request, SellerService sellers, CancellationToken ct) =>
        TypedResults.Created((string?)null, await sellers.CreateAsync(request, ct));

    private static async Task<Ok<SellerView>> UpdateSellerAsync(Guid id, SellerRequest request, SellerService sellers, CancellationToken ct) =>
        TypedResults.Ok(await sellers.UpdateAsync(id, request, ct));

    private static async Task<Ok<PagedResult<PurchaseListItem>>> ListPurchasesAsync(HttpContext context, PurchaseService purchases, CancellationToken ct,
        string? status = null, string? q = null, int page = 1, int pageSize = 25, bool owed = false)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await purchases.ListAsync(new PurchaseQuery(status, q, page, pageSize, owed), ct,
            includeCosts: context.HasPermission(ViewCosts)));
    }

    private static async Task<Ok<PurchaseOwedSummary>> GetOwedSummaryAsync(HttpContext context, PurchaseService purchases, CancellationToken ct)
    {
        if (!context.HasPermission(ViewCosts))
        {
            throw new ApiProblemException(StatusCodes.Status403Forbidden,
                "Viewing cost or balance information requires the Inventory.ViewCosts permission.",
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = "PERMISSION_REQUIRED",
                    ["action"] = "purchasing.view_owed_summary",
                    ["requiredPermissions"] = new[] { ViewCosts },
                    ["missingPermissions"] = new[] { ViewCosts }
                });
        }
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await purchases.OwedSummaryAsync(ct));
    }

    private static async Task<Ok<PurchaseView>> GetPurchaseAsync(Guid id, HttpContext context, PurchaseService purchases, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await purchases.GetAsync(id, ct,
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials)));
    }

    private static async Task<Created<PurchaseView>> CreatePurchaseAsync(PurchaseRequest request, HttpContext context, PurchaseService purchases,
        PartnerService partners, CancellationToken ct)
    {
        var actorId = context.RequireUserId();
        await EnsureFinancingPartnersAsync(request, context, partners, ct);
        return TypedResults.Created((string?)null, await purchases.CreateAsync(request, actorId, ct,
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials)));
    }

    private static async Task<Ok<PurchaseView>> UpdatePurchaseAsync(Guid id, PurchaseRequest request, HttpContext context,
        PurchaseCommissionCoordinator coordinator, PartnerService partners, CancellationToken ct)
    {
        await EnsureFinancingPartnersAsync(request, context, partners, ct);
        return TypedResults.Ok(await coordinator.UpdateDraftAsync(id, request,
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials), cancellationToken: ct));
    }

    /// <summary>A draft line may only name an active financed-parts partner (Retail owns partners; the receipt checks again).</summary>
    private static async Task EnsureFinancingPartnersAsync(PurchaseRequest request, HttpContext context, PartnerService partners, CancellationToken ct)
    {
        var lines = request.Lines ?? [];
        if (lines.Any(line => line.PartnerId is not null || line.PartnerPercent is not null)
            && !context.HasPermission("Finance.ManagePartnerAgreements"))
        {
            throw new PurchasingException(StatusCodes.Status403Forbidden, "Partner financing requires the Finance.ManagePartnerAgreements permission.",
                new Dictionary<string, object?>
                {
                    ["code"] = "PERMISSION_REQUIRED",
                    ["action"] = "purchase.assign_partner",
                    ["requiredPermissions"] = new[] { "Finance.ManagePartnerAgreements" },
                    ["missingPermissions"] = new[] { "Finance.ManagePartnerAgreements" }
                });
        }
        foreach (var partnerId in lines.Select(line => line.PartnerId).OfType<Guid>().Distinct())
            await partners.EnsureCanFinanceAsync(partnerId, ct);
    }

    private static async Task<Ok<PurchaseView>> CancelPurchaseAsync(Guid id, PurchaseVersionRequest request, HttpContext context,
        PurchaseCommissionCoordinator coordinator, CancellationToken ct) =>
        TypedResults.Ok(await coordinator.CancelDraftAsync(id, request.RowVersion, context.RequireUserId(),
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials), cancellationToken: ct));

    private static async Task<Ok<PurchaseView>> CancelPurchaseRemainingAsync(Guid id, PurchaseVersionRequest request, HttpContext context,
        PurchaseCommissionCoordinator coordinator, CancellationToken ct) =>
        TypedResults.Ok(await coordinator.CancelRemainingAsync(id, request.RowVersion, context.RequireUserId(),
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials), cancellationToken: ct));

    private static async Task<Ok<PurchaseReceived>> ReceivePurchaseAsync(Guid id, HttpContext context, PurchaseReceiptService receipts, CancellationToken ct)
    {
        PurchaseReceiveRequest? request = null;
        if (context.Request.HasJsonContentType() && (context.Request.ContentLength is null or > 0))
        {
            request = await context.Request.ReadFromJsonAsync<PurchaseReceiveRequest>(ct);
        }
        return TypedResults.Ok(await receipts.ReceiveAsync(id, context.RequireUserId(), ct,
            includeCosts: context.HasPermission(ViewCosts),
            includeSerials: context.HasPermission(ViewSerials),
            canDisburse: context.HasPermission(Disburse),
            request: request));
    }

    private static async Task<Ok<PurchaseView>> PostPurchaseBillAsync(Guid id, PurchaseVersionRequest request, HttpContext context, PurchaseService purchases, CancellationToken ct) =>
        TypedResults.Ok(await purchases.PostBillAsync(id, request.RowVersion, context.RequireUserId(), ct,
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials)));

    private static async Task<Ok<PurchaseView>> ApplyPurchaseCreditAsync(Guid id, ApplySupplierCreditRequest request, HttpContext context,
        SupplierCreditService credits, CancellationToken ct) =>
        TypedResults.Ok(await credits.ApplyToPurchaseAsync(id, request, context.RequireUserId(),
            includeCosts: context.HasPermission(ViewCosts), includeSerials: context.HasPermission(ViewSerials), cancellationToken: ct));

    private static async Task<Ok<PurchaseView>> PayPurchaseAsync(Guid id, PurchasePaymentRequest request, HttpContext context, PurchasePaymentService payments, CancellationToken ct) =>
        TypedResults.Ok(await payments.PayAsync(id, request, context.RequireUserId(), ct,
            canPostBill: context.HasPermission(PostBill), includeCosts: context.HasPermission(ViewCosts),
            includeSerials: context.HasPermission(ViewSerials)));
}

public sealed record PurchaseVersionRequest(long RowVersion);
