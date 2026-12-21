using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private const string ViewCosts = "Inventory.ViewCosts";
    private const string ViewSerials = "Inventory.ViewSerials";

    private static async Task<Ok<IReadOnlyList<AssemblyView>>> ListAssembliesAsync(HttpContext context, AssemblyService assemblies, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await assemblies.ListAssembliesAsync(context.HasPermission(ViewCosts), context.HasPermission(ViewSerials), ct));
    }

    private static async Task<Ok<AssemblyView>> GetAssemblyAsync(Guid id, HttpContext context, AssemblyService assemblies, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await assemblies.GetAsync(id, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));
    }

    private static async Task<Ok<IReadOnlyList<AssemblyPublicView>>> ListPublishedAssembliesAsync(HttpContext context, AssemblyService assemblies, OfferService offers, StoreReadCache readCache, CancellationToken ct,
        string? usage = null, decimal? minPrice = null, decimal? maxPrice = null)
    {
        var canPreview = context.HasPermission("Storefront.PreviewMaintenance");
        context.Response.Headers.CacheControl = canPreview ? "no-store" : "no-cache";
        var list = await assemblies.ListPublishedAssembliesAsync(new AssemblyStoreQuery(usage, minPrice, maxPrice), ct, includeScheduled: canPreview);
        var activeOffers = canPreview ? await offers.GetActiveOfferMapAsync(ct) : await readCache.GetActiveOffersAsync(offers, ct);
        if (activeOffers.ByAssemblyId.Count == 0) return TypedResults.Ok(list);
        return TypedResults.Ok<IReadOnlyList<AssemblyPublicView>>(list.Select(build =>
        {
            var match = activeOffers.FindAssembly(build.Id) ?? activeOffers.FindAssemblyByCode(build.Code);
            return match is not null && match.OfferPrice < build.SalePrice
                ? build with { OfferPrice = match.OfferPrice, OfferEndsAtUtc = match.EndsAtUtc }
                : build;
        }).ToList());
    }

    private static async Task<Ok<AssemblyPublicView>> GetPublishedAssemblyAsync(string code, HttpContext context, AssemblyService assemblies, OfferService offers, StoreReadCache readCache, CancellationToken ct)
    {
        var canPreview = context.HasPermission("Storefront.PreviewMaintenance");
        context.Response.Headers.CacheControl = canPreview ? "no-store" : "no-cache";
        var build = await assemblies.GetPublishedAssemblyAsync(code, ct, includeScheduled: canPreview);
        var activeOffers = canPreview ? await offers.GetActiveOfferMapAsync(ct) : await readCache.GetActiveOffersAsync(offers, ct);
        var match = activeOffers.FindAssembly(build.Id) ?? activeOffers.FindAssemblyByCode(build.Code);
        if (match is not null && match.OfferPrice < build.SalePrice)
            build = build with { OfferPrice = match.OfferPrice, OfferEndsAtUtc = match.EndsAtUtc };
        return TypedResults.Ok(build);
    }

    private static async Task<Ok<AssemblyView>> CreateAssemblyAsync(AssemblyCreateRequest request, HttpContext context, AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.CreateAssemblyAsync(request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<IReadOnlyList<AssemblyView>>> CopyAssemblyAsync(Guid id, AssemblyCopyRequest request, HttpContext context,
        AssemblyCopyService copies, CancellationToken ct) =>
        TypedResults.Ok(await copies.CopyAsync(id, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    /// <summary>The build warranty is chosen from the store settings list (Storefront), so the label is resolved here.</summary>
    private static async Task<Ok<AssemblyView>> UpdateAssemblyAsync(Guid id, AssemblyEditRequest request, HttpContext context,
        AssemblyService assemblies, StoreSettingsService settings, CancellationToken ct)
    {
        var (label, months) = WarrantyChoice.Resolve(await WarrantyChoice.LoadOptionsAsync(settings, ct), request.WarrantyLabel);
        var update = new AssemblyUpdateRequest(request.Name, request.PublicTitleAr, request.PublicTitleEn, request.SalePrice,
            request.RowVersion, request.Usage, request.SellMode, label, months, request.Copies ?? 1, request.SuitableForAr, request.SuitableForEn,
            request.PublishAtUtc, request.UnpublishAtUtc, request.StockMode);
        return TypedResults.Ok(await assemblies.UpdateAssemblyAsync(id, update, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));
    }

    private static async Task<Ok<AssemblyView>> SetAllocationsAsync(Guid id, AssemblyAllocationRequest request, HttpContext context,
        AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.SetAssemblyAllocationsAsync(id, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<AssemblyView>> PublishAssemblyAsync(Guid id, RetailVersionRequest request, HttpContext context,
        AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.SetAssemblyPublishedAsync(id, true, request.RowVersion, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<AssemblyView>> UnpublishAssemblyAsync(Guid id, RetailVersionRequest request, HttpContext context,
        AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.SetAssemblyPublishedAsync(id, false, request.RowVersion, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<AssemblyView>> DisassembleAsync(Guid id, RetailVersionRequest request, HttpContext context,
        AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.DisassembleAsync(id, request.RowVersion, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<AssemblyView>> AddAssemblyPartAsync(Guid id, AssemblyAddPartRequest request, HttpContext context,
        AssemblyPartService parts, CancellationToken ct) =>
        TypedResults.Ok(await parts.AddPartAsync(id, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    /// <summary>
    /// A part that is not in stock: warranty from the settings list and specs checked against the category schema (Catalog).
    /// With a seller it is bought through a received purchase (the seller is owed what is not paid now); without one it is just added.
    /// </summary>
    private static async Task<Ok<AssemblyView>> AddNewAssemblyPartAsync(Guid id, AssemblyNewPartBody request, HttpContext context,
        AssemblyPartService parts, BuildPartPurchaseService boughtParts, StoreSettingsService settings, CategorySpecService categorySpecs, CancellationToken ct)
    {
        if ((request.PartnerId is not null || request.PartnerPercentOverride is not null) && !context.HasPermission("Finance.ManagePartnerAgreements"))
            throw new ApiProblemException(StatusCodes.Status403Forbidden, "Assigning a financing partner requires Finance.ManagePartnerAgreements.");
        if (request.SellerId is Guid sellerId)
        {
            if (!context.HasPermission("Purchasing.CreateOrder") || !context.HasPermission("Purchasing.ReceiveGoods"))
                throw new ApiProblemException(StatusCodes.Status403Forbidden, "Buying a build part from a seller needs the purchase and receiving permissions.");
            var needsDisburse = request.PayFromCash && request.PaidAmount > 0 && PurchaseRules.MoneyMethodOf(request.PaymentMethod) is not null;
            if (needsDisburse && !context.HasPermission("Finance.Disburse"))
            {
                throw new ApiProblemException(StatusCodes.Status403Forbidden,
                    "Disbursing cash when receiving a purchase requires the Finance.Disburse permission.",
                    extensions: new Dictionary<string, object?>
                    {
                        ["code"] = "PERMISSION_REQUIRED",
                        ["action"] = "assembly.buy_part_with_disbursement",
                        ["requiredPermissions"] = new[] { "Purchasing.CreateOrder", "Purchasing.ReceiveGoods", "Finance.Disburse" },
                        ["missingPermissions"] = new[] { "Finance.Disburse" }
                    });
            }
            var line = new PurchaseLineRequest(request.ModelName, request.Condition, 1, request.AcquisitionCost, request.Price, request.CategoryId,
                request.ProductId, request.WithBoardExtra, request.AloneExtra, request.SerialNumber, request.PartnerPercentOverride, request.IsHidden,
                request.WarrantyLabel, request.HasBox, request.InternalNote, request.Specs, request.PartnerId, request.BrandId);
            return TypedResults.Ok(await boughtParts.AddAsync(id, request.RowVersion, line,
                new BuildPartSource(sellerId, request.PaymentMethod, request.PaidAmount, request.PayFromCash), context.HasPermission(ViewCosts),
                context.RequireUserId(), ct, canDisburse: context.HasPermission("Finance.Disburse"), includeSerials: context.HasPermission(ViewSerials)));
        }
        if (!context.HasPermission("Inventory.StockAdjust"))
            throw new ApiProblemException(StatusCodes.Status403Forbidden, "Adding an unpurchased part directly into stock requires Inventory.StockAdjust.");

        var (label, months) = WarrantyChoice.Resolve(await WarrantyChoice.LoadOptionsAsync(settings, ct), request.WarrantyLabel);
        var specs = await categorySpecs.CheckValuesAsync(request.CategoryId, request.Specs ?? [], ct);
        var part = new ReceiptLine(request.ModelName ?? string.Empty, request.Condition ?? string.Empty, 1, request.AcquisitionCost,
            request.Price, request.CategoryId, request.ProductId, request.WithBoardExtra, request.AloneExtra, request.SerialNumber,
            request.PartnerPercentOverride, label, months, request.HasBox, request.IsHidden, request.InternalNote, specs, request.PartnerId,
            request.BrandId);
        return TypedResults.Ok(await parts.AddNewPartAsync(id, new AssemblyNewPartRequest(part, request.RowVersion), context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));
    }

    private static async Task<Ok<AssemblyView>> SetPlannedAssemblyPartsAsync(Guid id, AssemblyPlannedPartsRequest request, HttpContext context,
        AssemblyPartService parts, CancellationToken ct) =>
        TypedResults.Ok(await parts.SetPlannedPartsAsync(id, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<AssemblyView>> UpdateAssemblyPartAsync(Guid id, Guid unitId, AssemblyPartBody request, HttpContext context,
        AssemblyPartService parts, StoreSettingsService settings, CancellationToken ct)
    {
        if ((request.PartnerId is not null || request.PartnerPercentOverride is not null) && !context.HasPermission("Finance.ManagePartnerAgreements"))
            throw new ApiProblemException(StatusCodes.Status403Forbidden, "Changing a part's financing partner requires Finance.ManagePartnerAgreements.");
        var (label, months) = WarrantyChoice.Resolve(await WarrantyChoice.LoadOptionsAsync(settings, ct), request.WarrantyLabel);
        var update = new AssemblyPartUpdateRequest(request.PartPrice, label, months, request.PartnerPercentOverride, request.PartnerId, request.RowVersion);
        return TypedResults.Ok(await parts.UpdatePartAsync(id, unitId, update, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));
    }

    private static async Task<Ok<IReadOnlyList<AssemblyView>>> RemoveAssemblyPartAsync(Guid id, Guid unitId, AssemblyRemovePartRequest request, HttpContext context,
        AssemblyPartService parts, CancellationToken ct) =>
        TypedResults.Ok(await parts.RemovePartAsync(id, unitId, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<IReadOnlyList<AssemblyView>>> ReplaceAssemblyPartAsync(Guid id, Guid unitId, AssemblyReplacePartRequest request, HttpContext context,
        AssemblyPartService parts, CancellationToken ct) =>
        TypedResults.Ok(await parts.ReplacePartAsync(id, unitId, request, context.HasPermission(ViewCosts), ct, context.HasPermission(ViewSerials)));

    private static async Task<Ok<IReadOnlyList<StockItemPhoto>>> AddAssemblyPhotoAsync(Guid id, HttpContext context, AssemblyService assemblies,
        ICatalogMediaStorage storage, CatalogMediaOptions options, MediaWatermarkSource watermarks, CancellationToken ct,
        string? altText = null, bool isRealConditionPhoto = false)
    {
        await assemblies.GetAsync(id, false, ct);
        var upload = await CatalogEndpoints.ReadSingleImageAsync(context, options, ct);
        var stored = await storage.SaveImageAsync(id, Guid.CreateVersion7(), upload, await watermarks.ForPhotosAsync(ct), ct);
        var cleanAlt = string.IsNullOrWhiteSpace(altText) ? null : altText.Trim()[..Math.Min(altText.Trim().Length, 240)];
        var photo = new StockItemPhoto(stored.StorageKey, stored.ThumbnailStorageKey, cleanAlt, stored.ContentHash, stored.Width, stored.Height, isRealConditionPhoto);
        try
        {
            return TypedResults.Ok(await assemblies.AddPhotoAsync(id, photo, ct));
        }
        catch
        {
            await storage.DeleteAsync(stored.StorageKey, CancellationToken.None);
            throw;
        }
    }

    private static async Task<Ok<IReadOnlyList<StockItemPhoto>>> ReorderAssemblyPhotosAsync(Guid id, PhotoOrderRequest request, AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.ReorderPhotosAsync(id, request.StorageKeys, ct));

    private static async Task<Ok<IReadOnlyList<StockItemPhoto>>> UpdateAssemblyPhotoMetaAsync(Guid id, PhotoMetaRequest request, AssemblyService assemblies, CancellationToken ct) =>
        TypedResults.Ok(await assemblies.UpdatePhotoMetaAsync(id, request.StorageKey, request.AltText, request.IsRealConditionPhoto, ct));

    private static async Task<NoContent> RemoveAssemblyPhotoAsync(Guid id, string storageKey, AssemblyService assemblies,
        ICatalogMediaStorage storage, CatalogMediaMaintenanceService maintenance, CancellationToken ct)
    {
        var photo = await assemblies.RemovePhotoAsync(id, storageKey, ct);
        await MediaReferenceDeletion.DeleteUnreferencedPhotoFilesAsync(photo, storage, maintenance, ct);
        return TypedResults.NoContent();
    }
}

/// <summary>Build card edit; <paramref name="WarrantyLabel"/> is one of the settings warranty options (empty = per part).</summary>
public sealed record AssemblyEditRequest(string? Name, string? PublicTitleAr, string? PublicTitleEn, decimal SalePrice, long RowVersion,
    string? Usage = null, string? SellMode = null, string? WarrantyLabel = null, int? Copies = null, string? SuitableForAr = null,
    string? SuitableForEn = null, DateTimeOffset? PublishAtUtc = null, DateTimeOffset? UnpublishAtUtc = null, string? StockMode = null);
/// <summary>Per-part edit; an empty <paramref name="WarrantyLabel"/> means "use the build's warranty".</summary>
public sealed record AssemblyPartBody(decimal PartPrice, string? WarrantyLabel, decimal? PartnerPercentOverride, Guid? PartnerId, long RowVersion);
public sealed record AssemblyNewPartBody(string? ModelName, string? Condition, decimal AcquisitionCost, decimal Price, long RowVersion,
    Guid? CategoryId = null, Guid? ProductId = null, decimal? WithBoardExtra = null, decimal? AloneExtra = null, string? SerialNumber = null,
    decimal? PartnerPercentOverride = null, string? WarrantyLabel = null, bool HasBox = false, bool IsHidden = false,
    string? InternalNote = null, Dictionary<string, string>? Specs = null, Guid? PartnerId = null, Guid? BrandId = null,
    Guid? SellerId = null, string? PaymentMethod = null, decimal PaidAmount = 0m, bool PayFromCash = true);
