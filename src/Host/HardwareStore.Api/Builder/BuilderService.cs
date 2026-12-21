using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>
/// The PC builder (roadmap 2.13). It spans Catalog (slots, compatibility specs), Retail (items, prices, quote),
/// Storefront (active offers, settings) and PcBuilder (rules), so it lives in Host. Checking never throws for items that are gone,
/// so a saved link keeps working.
/// </summary>
public sealed class BuilderService(BuilderCatalogLoader catalogs, BuilderItemService items, QuoteService quotes, StoreSettingsService settings,
    OfferService offers, IPriceOptionSource priceOptions)
{
    private const int OptionPageSize = 24;

    private sealed record Resolved(BuilderItemView Item, int Quantity, BuilderPart Part);

    public async Task<IReadOnlyList<BuilderSlotView>> SlotsAsync(CancellationToken cancellationToken) =>
        (await catalogs.LoadAsync(cancellationToken)).Slots;

    public async Task<BuilderEvaluation> CheckAsync(IReadOnlyList<BuilderPartInput>? parts, CancellationToken cancellationToken,
        bool allowStaleSlots = false)
    {
        var catalog = await catalogs.LoadAsync(cancellationToken);
        return await EvaluateAsync(catalog, parts, allowStaleSlots, cancellationToken);
    }

    /// <summary>Items of one slot with the problems each would cause next to the parts already chosen; sold-out items stay in the list.</summary>
    public async Task<PagedResult<BuilderOptionView>> OptionsAsync(string? slotName, IReadOnlyList<BuilderPartInput>? parts, string? condition, string? search,
        int page, CancellationToken cancellationToken)
    {
        var slot = BuilderSlot.Parse(slotName);
        var catalog = await catalogs.LoadAsync(cancellationToken);
        var categoryIds = catalog.CategoryIdsOf(slot);
        if (categoryIds.Count == 0) return new PagedResult<BuilderOptionView>([], 1, OptionPageSize, 0);
        var (found, _) = await ResolveAsync(catalog, parts, allowStaleSlots: false, cancellationToken);
        // A slot that takes one model is replaced by the option; a slot that takes several (storage) keeps what is already in it.
        var replaces = BuilderSlot.LimitOf(slot).MaxParts == 1;
        var chosen = found.Select(entry => entry.Part).Where(part => !replaces || part.Slot != slot).ToList();
        // A replacement keeps the quantity of the part it replaces (three fans stay three), so its power and limits are judged at that quantity.
        var quantity = replaces ? found.Select(entry => entry.Part).FirstOrDefault(part => part.Slot == slot)?.Quantity ?? 1 : 1;
        var baseline = BuilderRules.Evaluate(chosen, catalog.CompatibilityKeys).Issues;
        var list = await items.ListOptionsAsync(categoryIds, condition, search, page, OptionPageSize, cancellationToken);
        var activeOffers = await offers.GetActiveOfferMapAsync(cancellationToken);
        var pricingMeta = await items.GetPricingMetaAsync(list.Items.Select(i => i.StockItemId).ToList(), cancellationToken);
        var wouldUseBuildPrice = BuilderRules.UsesBuildPrice([.. chosen.Select(p => p.Slot), slot]);
        var options = list.Items.Select(item =>
        {
            var others = chosen.Where(part => part.Code != item.Code).ToList();
            var effectiveQuantity = item.Available > 0 ? Math.Min(quantity, item.Available) : quantity;
            var check = BuilderRules.Evaluate([.. others, new BuilderPart(slot, item.Code, effectiveQuantity, item.Specs)], catalog.CompatibilityKeys);
            var issues = check.Issues.Where(issue => IsCausedBy(issue, slot, baseline)).ToList();
            var enriched = WithActiveOffer(item, pricingMeta.GetValueOrDefault(item.StockItemId), activeOffers,
                wouldUseBuildPrice ? item.Prices.InBuild : item.Prices.Alone, effectiveQuantity).Item;
            return new BuilderOptionView(enriched, issues, !issues.Any(issue => issue.Level == BuilderIssueLevel.Conflict), item.Available > 0);
        }).ToList();
        return new PagedResult<BuilderOptionView>(options, list.Page, list.PageSize, list.Total);
    }

    /// <summary>"Edit this build": the same models from free stock as a new selection; parts that cannot be matched or exceed stock are listed.</summary>
    public async Task<BuilderFromBuildView> FromBuildAsync(string code, CancellationToken cancellationToken)
    {
        var catalog = await catalogs.LoadAsync(cancellationToken);
        var match = await items.MatchBuildAsync(code, cancellationToken);
        var unmatched = new List<UnmatchedPartView>();
        var heldBySlot = new Dictionary<string, List<(string Code, int Quantity)>>();
        var quantities = new Dictionary<string, int>();
        foreach (var part in match.Parts)
        {
            var found = part.Match;
            var slot = found is null ? null : catalog.SlotOf(found.CategoryId);
            var held = slot is null ? [] : heldBySlot.TryGetValue(slot, out var list) ? list : heldBySlot[slot] = [];
            if (found is null || slot is null || !BuilderRules.Fits(slot, held, found.Code) || quantities.GetValueOrDefault(found.Code) >= found.Available)
            {
                unmatched.Add(new UnmatchedPartView(part.ModelName, part.Condition));
                continue;
            }
            quantities[found.Code] = quantities.GetValueOrDefault(found.Code) + 1;
            held.RemoveAll(entry => entry.Code == found.Code);
            held.Add((found.Code, quantities[found.Code]));
        }
        var evaluation = await EvaluateAsync(catalog, quantities.Select(entry => new BuilderPartInput(entry.Key, entry.Value)).ToList(),
            allowStaleSlots: false, cancellationToken);
        return new BuilderFromBuildView(match.Code, match.Title, match.Usage, evaluation, unmatched);
    }

    /// <summary>A shareable quote of the build, priced like an online order (live price options, active offers, and in-build price when it qualifies).</summary>
    public async Task<QuoteDocument> QuoteAsync(string? name, string? usage, IReadOnlyList<BuilderPartInput>? parts, CancellationToken cancellationToken)
    {
        var title = SavedBuildRules.CleanName(name);
        var parsedUsage = AssemblyUsage.Parse(usage);
        var catalog = await catalogs.LoadAsync(cancellationToken);
        var evaluation = await EvaluateAsync(catalog, parts, allowStaleSlots: false, cancellationToken);
        if (!evaluation.CanOrder) throw new PcBuilderException(409, "This build cannot be ordered as it is.");
        var activeOffers = await offers.GetActiveOfferMapAsync(cancellationToken);
        var liveOptions = await LoadPriceOptionsAsync(cancellationToken);
        static AppliedOfferSnapshot? ToSnapshot(ActiveOfferMatch? match) =>
            match is null ? null : new AppliedOfferSnapshot(match.OfferId, match.TitleAr, match.TitleEn, match.OfferPrice, match.EndsAtUtc, match.AllowBelowCost, match.ApprovedUnitIds, match.ApprovedUnitMaxCosts);
        var quote = await quotes.QuoteAsync(new QuoteRequest(evaluation.CartLines), catalog.BuildPriceRule, cancellationToken,
            liveOptions,
            offerForStockItem: (stockItemId, productId) => ToSnapshot(activeOffers.FindStockItem(stockItemId, productId)),
            offerForAssembly: assemblyId => ToSnapshot(activeOffers.FindAssembly(assemblyId)));
        return new QuoteDocument(quote with { Title = title, Usage = parsedUsage }, InvoiceDocuments.Branding(await settings.GetAdminAsync(cancellationToken)));
    }

    private async Task<BuilderEvaluation> EvaluateAsync(BuilderCatalog catalog, IReadOnlyList<BuilderPartInput>? input,
        bool allowStaleSlots, CancellationToken cancellationToken)
    {
        var (found, missing) = await ResolveAsync(catalog, input, allowStaleSlots, cancellationToken);
        var check = BuilderRules.Evaluate(found.Select(entry => entry.Part).ToList(), catalog.CompatibilityKeys);
        var usesBuildPrice = BuilderRules.UsesBuildPrice(found.Select(entry => entry.Part.Slot));
        var priceOption = usesBuildPrice ? OrderPriceOption.InBuild : OrderPriceOption.Alone;
        var activeOffers = await offers.GetActiveOfferMapAsync(cancellationToken);
        var pricingMeta = await items.GetPricingMetaAsync(found.Select(entry => entry.Item.StockItemId).ToList(), cancellationToken);
        var liveOptions = !usesBuildPrice ? await LoadPriceOptionsAsync(cancellationToken) : PriceOptionRule.Open;

        var issues = check.Issues.ToList();
        var parts = new List<BuilderPartView>(found.Count);
        foreach (var entry in found)
        {
            var meta = pricingMeta.GetValueOrDefault(entry.Item.StockItemId);
            if (!usesBuildPrice)
            {
                var offered = liveOptions.ForItem(entry.Item.CategoryId, meta?.OwnPriceOptions);
                if (!offered.Allows(OrderPriceOption.Alone))
                    issues.Add(new BuilderIssue(BuilderIssueLevel.Conflict, BuilderIssueCode.RequiresBuild, entry.Part.Slot, null, null));
            }
            var baseUnitPrice = usesBuildPrice ? entry.Item.Prices.InBuild : entry.Item.Prices.Alone;
            var (enrichedItem, effectiveOffer, offerId) = WithActiveOffer(entry.Item, meta, activeOffers, baseUnitPrice, entry.Quantity);
            var unitPrice = effectiveOffer ?? baseUnitPrice;
            parts.Add(new BuilderPartView(entry.Part.Slot, enrichedItem, entry.Quantity, unitPrice, decimal.Round(unitPrice * entry.Quantity, 2),
                entry.Item.Available >= entry.Quantity, baseUnitPrice, effectiveOffer, offerId));
        }
        var hasConflicts = issues.Any(issue => issue.Level == BuilderIssueLevel.Conflict);
        var canOrder = parts.Count > 0 && missing.Count == 0 && !hasConflicts && parts.All(part => part.IsAvailable);
        var cartLines = found.Select(entry => new OrderLineRequest(entry.Item.StockItemId, null, entry.Quantity, priceOption)).ToList();
        return new BuilderEvaluation(parts, missing, issues, check.PowerEstimateWatts, check.PsuCapacityWatts, usesBuildPrice, priceOption,
            parts.Sum(part => part.LineTotal), canOrder, cartLines);
    }

    private async Task<PriceOptionRule> LoadPriceOptionsAsync(CancellationToken cancellationToken) =>
        priceOptions is CatalogPriceOptionSource live
            ? await live.LoadFreshAsync(cancellationToken)
            : await priceOptions.LoadAsync(cancellationToken);

    private static (BuilderItemView Item, decimal? EffectiveOffer, Guid? OfferId) WithActiveOffer(
        BuilderItemView item, BuilderItemPricingMeta? meta, ActiveOfferMap activeOffers, decimal basePrice, int quantity)
    {
        var match = activeOffers.FindStockItem(item.StockItemId, meta?.ProductId);
        if (match is null) return (item, null, null);
        var offerPrice = decimal.Round(match.OfferPrice, 2);
        if (offerPrice <= 0m || offerPrice >= basePrice) return (item, null, null);

        var requiredQty = Math.Max(1, quantity);
        var units = meta?.AvailableUnitsFifo;
        if (units is not null)
        {
            if (units.Count < requiredQty) return (item, null, null);
            for (var i = 0; i < requiredQty; i++)
            {
                var unit = units[i];
                if (offerPrice >= unit.AcquisitionCost) continue;
                var approved = match.AllowBelowCost
                    && match.ApprovedUnitIds is not null
                    && match.ApprovedUnitIds.Contains(unit.Id)
                    && (match.ApprovedUnitMaxCosts is null
                        || (match.ApprovedUnitMaxCosts.TryGetValue(unit.Id, out var maxCost) && unit.AcquisitionCost <= maxCost));
                if (!approved) return (item, null, null);
            }
            return (item with { OfferPrice = offerPrice, OfferEndsAtUtc = match.EndsAtUtc }, offerPrice, match.OfferId);
        }

        var safeOffer = OfferPriceFloor.EffectiveOfferPrice(offerPrice, meta?.MinCost, basePrice, match.AllowBelowCost);
        if (safeOffer is null) return (item, null, null);
        return (item with { OfferPrice = safeOffer, OfferEndsAtUtc = match.EndsAtUtc }, safeOffer, match.OfferId);
    }

    /// <summary>Loads the selected items in slot order; codes that are not published (or left the builder on saved reads) are returned apart.</summary>
    private async Task<(IReadOnlyList<Resolved> Found, IReadOnlyList<string> Missing)> ResolveAsync(BuilderCatalog catalog,
        IReadOnlyList<BuilderPartInput>? input, bool allowStaleSlots, CancellationToken cancellationToken)
    {
        var selection = BuilderRules.NormalizeSelection(input?.Select(part => (part.Code, part.Quantity)).ToList());
        var loaded = await items.GetByCodesAsync(selection.Select(part => part.Code).ToList(), cancellationToken);
        var found = new List<Resolved>();
        var missing = new List<string>();
        foreach (var (code, quantity) in selection)
        {
            var item = loaded.FirstOrDefault(view => view.Code == code);
            if (item is null) { missing.Add(code); continue; }
            var slot = catalog.SlotOf(item.CategoryId);
            if (slot is null && allowStaleSlots) { missing.Add(code); continue; }
            found.Add(new Resolved(item, quantity, new BuilderPart(slot ?? string.Empty, code, quantity, item.Specs)));
        }
        var ordered = BuilderRules.InSlotOrder(found.Select(entry => entry.Part).ToList());
        return (ordered.Select(part => found.Single(entry => entry.Part.Code == part.Code)).ToList(), missing);
    }

    /// <summary>
    /// An option's own problems: those that involve its slot, plus a power problem the chosen parts did not have before
    /// (a part that pushes the build over the power supply's output).
    /// </summary>
    private static bool IsCausedBy(BuilderIssue issue, string slot, IReadOnlyList<BuilderIssue> baseline) =>
        issue.Slot == slot || issue.OtherSlot == slot
        || ((issue.Code == BuilderIssueCode.PowerOverCapacity || issue.Code == BuilderIssueCode.PowerNearCapacity)
            && baseline.All(entry => entry.Code != issue.Code));
}
