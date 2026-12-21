using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Stateless server-side evaluation of the browser cart (DEC-06, P05-DEC-03, P05-DEC-04, P05-DEC-05):
/// re-verifies every item/build against live PostgreSQL stock, visibility, FIFO per-unit offer floors (including owner below-cost scope),
/// price options, CPU+BOARD bundle rules, 1:1 WithBoard motherboard coverage, read-only line-level coupon eligibility
/// (offer-stacking, per-unit cost protection, phone+account identity, and phone-change invalidation), minimum order, and shipping.
/// Saves nothing and never reserves stock or consumes coupon uses.
/// </summary>
public sealed class CartEvaluationService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private sealed record ParsedRequestLine(
        string Kind,
        string Code,
        int RequestedQuantity,
        string? RequestedOption,
        decimal? ExpectedUnitPrice,
        string? ExpectedPriceOption);

    private sealed class StockCandidate
    {
        public required ParsedRequestLine Request { get; init; }
        public required StockItem Item { get; init; }
        public required int DisplayedAvailable { get; init; }
        public required PriceOptionSet Offered { get; init; }
        public required int Quantity { get; set; }
        public required bool QuantityReduced { get; set; }
        public required string EffectiveOption { get; set; }
        public required bool RequestedInBuild { get; init; }
        public string? PreviousOption { get; set; }
        public bool CameFromBundleLoss { get; set; }
        public List<string> BaseReasons { get; } = [];
    }

    private sealed class BuildCandidate
    {
        public required ParsedRequestLine Request { get; init; }
        public required Assembly Assembly { get; init; }
        public required int CopiesAvailable { get; init; }
        public required int Quantity { get; init; }
        public required bool QuantityReduced { get; init; }
    }

    private sealed class ResolvedStockSlice
    {
        public required StockCandidate Source { get; init; }
        public required int Quantity { get; init; }
        public required int RequestedQuantity { get; init; }
        public required string EffectiveOption { get; init; }
        public required string? PreviousOption { get; init; }
        public required bool QuantityReduced { get; init; }
        public required List<string> Reasons { get; init; }
    }

    public async Task<CartEvaluationView> EvaluateAsync(CartEvaluateRequest request, CartEvaluationPolicy policy, CancellationToken cancellationToken = default)
    {
        var rawLines = request.Lines ?? [];
        if (rawLines.Count > OrderRules.MaxLines)
            throw new RetailException(400, $"An order needs between 1 and {OrderRules.MaxLines} lines.");
        if (request.ExpectedSubtotal is decimal expSubCheck && (expSubCheck < 0m || decimal.Round(expSubCheck, 2) != expSubCheck))
            throw new RetailException(400, "The expected subtotal must be zero or more.");
        if (request.ExpectedCouponDiscount is decimal expCpnCheck && (expCpnCheck < 0m || decimal.Round(expCpnCheck, 2) != expCpnCheck))
            throw new RetailException(400, "The expected coupon discount must be zero or more.");

        var fulfillment = string.IsNullOrWhiteSpace(request.FulfillmentMethod)
            ? OrderFulfillment.Delivery
            : OrderRules.Fulfillment(request.FulfillmentMethod);
        if (fulfillment == OrderFulfillment.Pickup && !policy.PickupEnabled)
            throw new RetailException(400, "Pickup from the store is not available.");
        if (!string.IsNullOrWhiteSpace(request.Governorate) && !EgyptGovernorates.IsKnown(request.Governorate.Trim().ToUpperInvariant()))
            throw new RetailException(400, "Choose the governorate for delivery.");

        var parsed = new List<ParsedRequestLine>(rawLines.Count);
        foreach (var line in rawLines)
        {
            if (line.Quantity is < 1 or > OrderRules.MaxLines)
                throw new RetailException(400, "Line quantity must be between 1 and 50.");
            if (line.ExpectedUnitPrice is decimal expected && (expected < 0m || decimal.Round(expected, 2) != expected))
                throw new RetailException(400, "Expected unit price must be zero or more with at most 2 decimals.");
            var opt = ParseOptionalPriceOption(line.PriceOption);
            var expectedOpt = ParseOptionalPriceOption(line.ExpectedPriceOption);
            if (PublicCode.TryNormalize(line.Code, PublicCode.Build, out var buildCode))
                parsed.Add(new ParsedRequestLine("Build", buildCode, line.Quantity, opt, line.ExpectedUnitPrice, expectedOpt));
            else if (PublicCode.TryNormalize(line.Code, PublicCode.StockItem, out var stockCode))
                parsed.Add(new ParsedRequestLine("Item", stockCode, line.Quantity, opt, line.ExpectedUnitPrice, expectedOpt));
            else
                throw new RetailException(400, "An order line code must be an MA or BLD code.");
        }

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);

        var stockCodes = parsed.Where(p => p.Kind == "Item").Select(p => p.Code).Distinct().ToArray();
        var buildCodes = parsed.Where(p => p.Kind == "Build").Select(p => p.Code).Distinct().ToArray();

        var visibleStocks = stockCodes.Length == 0
            ? new Dictionary<string, (StockItem Item, int RawAvailable)>(StringComparer.Ordinal)
            : (await db.StockItems.AsNoTracking()
                .Where(StockItemRules.PublishedFilter)
                .Where(item => (item.PublishAtUtc == null || item.PublishAtUtc <= now)
                    && (item.UnpublishAtUtc == null || item.UnpublishAtUtc > now)
                    && stockCodes.Contains(item.Code))
                .Select(item => new
                {
                    Item = item,
                    Available = item.Units.Count(unit => unit.Status == UnitStatus.Available)
                })
                .ToListAsync(cancellationToken))
                .ToDictionary(row => row.Item.Code, row => (row.Item, RawAvailable: row.Available), StringComparer.Ordinal);

        var visibleBuilds = buildCodes.Length == 0
            ? new Dictionary<string, Assembly>(StringComparer.Ordinal)
            : await db.Assemblies.AsNoTracking().WithUnits()
                .Where(a => a.Status == AssemblyStatus.Published
                    && (a.PublishAtUtc == null || a.PublishAtUtc <= now)
                    && (a.UnpublishAtUtc == null || a.UnpublishAtUtc > now)
                    && buildCodes.Contains(a.Code))
                .ToDictionaryAsync(a => a.Code, StringComparer.Ordinal, cancellationToken);

        var displayStockIds = visibleBuilds.Values
            .Where(a => a.StockMode == AssemblyStockMode.DisplayOnly)
            .SelectMany(a => a.PlannedParts.Where(p => p.StockItemId is not null).Select(p => p.StockItemId!.Value))
            .Distinct()
            .ToArray();
        var displayUnitCounts = displayStockIds.Length == 0
            ? new Dictionary<Guid, int>()
            : (await db.Units.AsNoTracking()
                .Where(u => displayStockIds.Contains(u.StockItemId) && u.Status == UnitStatus.Available)
                .GroupBy(u => u.StockItemId)
                .Select(g => new { StockItemId = g.Key, Count = g.Count() })
                .ToListAsync(cancellationToken))
                .ToDictionary(x => x.StockItemId, x => x.Count);
        var displayStockMeta = displayStockIds.Length == 0
            ? new Dictionary<Guid, int?>()
            : await db.StockItems.AsNoTracking()
                .Where(s => displayStockIds.Contains(s.Id))
                .ToDictionaryAsync(s => s.Id, s => s.MaxDisplayedCount, cancellationToken);

        var remainingStock = new Dictionary<Guid, int>();
        foreach (var (_, entry) in visibleStocks)
            remainingStock[entry.Item.Id] = StockItemRules.DisplayedAvailable(entry.RawAvailable, entry.Item.MaxDisplayedCount);
        foreach (var sid in displayStockIds)
        {
            if (remainingStock.ContainsKey(sid)) continue;
            var raw = displayUnitCounts.GetValueOrDefault(sid);
            remainingStock[sid] = StockItemRules.DisplayedAvailable(raw, displayStockMeta.GetValueOrDefault(sid));
        }

        // Pass 1: availability, visibility, and shared-stock quantity caps.
        var removed = new List<CartRemovedLineView>();
        var orderedEntries = new List<object>();
        var stockCandidates = new List<StockCandidate>();
        var usedPhysicalBuilds = new HashSet<Guid>();

        foreach (var line in parsed)
        {
            if (line.Kind == "Build")
            {
                if (!visibleBuilds.TryGetValue(line.Code, out var assembly))
                {
                    removed.Add(new CartRemovedLineView(line.Code, null, line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, CartChangeReason.RemovedUnavailable));
                    continue;
                }
                var buildTitle = assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name;
                if (assembly.StockMode == AssemblyStockMode.DisplayOnly)
                {
                    if (assembly.PlannedParts.Count == 0 || assembly.PlannedParts.Any(p => p.StockItemId is null))
                    {
                        removed.Add(new CartRemovedLineView(line.Code, null, line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, CartChangeReason.RemovedUnavailable));
                        continue;
                    }
                    var copiesAvailable = AssemblyService.ComputeDisplayAvailableCopies(assembly, remainingStock);
                    if (copiesAvailable < 1)
                    {
                        removed.Add(new CartRemovedLineView(line.Code, buildTitle, line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, CartChangeReason.RemovedOutOfStock));
                        continue;
                    }
                    foreach (var part in assembly.PlannedParts)
                    {
                        var sid = part.StockItemId!.Value;
                        remainingStock[sid] = Math.Max(0, remainingStock.GetValueOrDefault(sid) - 1);
                    }
                    orderedEntries.Add(new BuildCandidate
                    {
                        Request = line,
                        Assembly = assembly,
                        CopiesAvailable = copiesAvailable,
                        Quantity = 1,
                        QuantityReduced = line.RequestedQuantity > 1
                    });
                }
                else
                {
                    if (assembly.Units.Count == 0 || assembly.PlannedParts.Count > 0 || !usedPhysicalBuilds.Add(assembly.Id))
                    {
                        var reason = assembly.Units.Count == 0 || usedPhysicalBuilds.Contains(assembly.Id)
                            ? CartChangeReason.RemovedOutOfStock
                            : CartChangeReason.RemovedUnavailable;
                        removed.Add(new CartRemovedLineView(line.Code, reason == CartChangeReason.RemovedOutOfStock ? buildTitle : null,
                            line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, reason));
                        continue;
                    }
                    orderedEntries.Add(new BuildCandidate
                    {
                        Request = line,
                        Assembly = assembly,
                        CopiesAvailable = Math.Max(1, assembly.Copies),
                        Quantity = 1,
                        QuantityReduced = line.RequestedQuantity > 1
                    });
                }
                continue;
            }

            if (!visibleStocks.TryGetValue(line.Code, out var stockEntry))
            {
                removed.Add(new CartRemovedLineView(line.Code, null, line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, CartChangeReason.RemovedUnavailable));
                continue;
            }

            var item = stockEntry.Item;
            var displayedAvailable = StockItemRules.DisplayedAvailable(stockEntry.RawAvailable, item.MaxDisplayedCount);
            var availableLeft = remainingStock.GetValueOrDefault(item.Id);
            if (availableLeft < 1)
            {
                removed.Add(new CartRemovedLineView(line.Code, item.ModelName, line.RequestedOption ?? line.ExpectedPriceOption, line.RequestedQuantity, CartChangeReason.RemovedOutOfStock));
                continue;
            }

            var maxAllowedForLine = item.Condition == StockCondition.Used ? 1 : availableLeft;
            var qty = Math.Min(line.RequestedQuantity, maxAllowedForLine);
            remainingStock[item.Id] = Math.Max(0, availableLeft - qty);

            var offered = policy.PriceOptions.ForItem(item.CategoryId,
                StockItemRules.OwnPriceOptions(item.OffersAlone, item.OffersWithBoard, item.OffersInBuild));
            var initialOption = line.RequestedOption ?? offered.Default;
            var candidate = new StockCandidate
            {
                Request = line,
                Item = item,
                DisplayedAvailable = item.Condition == StockCondition.Used ? 1 : displayedAvailable,
                Offered = offered,
                Quantity = qty,
                QuantityReduced = qty < line.RequestedQuantity,
                EffectiveOption = initialOption,
                RequestedInBuild = initialOption == OrderPriceOption.InBuild
            };
            stockCandidates.Add(candidate);
            orderedEntries.Add(candidate);
        }

        // Pass 2 (DEC-06): Check CPU + BOARD bundle condition across surviving InBuild stock lines.
        var inBuildLines = stockCandidates.Where(c => c.RequestedInBuild).ToList();
        var hasCpu = inBuildLines.Any(c => c.Item.CategoryId is Guid id && policy.BuildPrice.CpuCategoryIds.Contains(id));
        var hasBoard = inBuildLines.Any(c => c.Item.CategoryId is Guid id && policy.BuildPrice.BoardCategoryIds.Contains(id));
        var usesBuildPrice = inBuildLines.Count > 0 && hasCpu && hasBoard;
        var bundleConditionLost = inBuildLines.Count > 0 && !usesBuildPrice;

        // Pass 2.5: Resolve provisional options (handling DEC-06 bundle loss & disabled options) then enforce P05-DEC-05 1:1 WithBoard coverage.
        var survivingBeforeWithBoard = new List<object>(orderedEntries.Count);
        foreach (var entry in orderedEntries)
        {
            if (entry is BuildCandidate)
            {
                survivingBeforeWithBoard.Add(entry);
                continue;
            }

            var stock = (StockCandidate)entry;
            if (stock.RequestedInBuild && bundleConditionLost)
            {
                if (stock.Offered.Allows(OrderPriceOption.Alone))
                {
                    stock.PreviousOption = OrderPriceOption.InBuild;
                    stock.EffectiveOption = OrderPriceOption.Alone;
                    stock.CameFromBundleLoss = true;
                    stock.BaseReasons.Add(CartChangeReason.BundleConditionLost);
                }
                else if (stock.Offered.Allows(OrderPriceOption.WithBoard))
                {
                    stock.PreviousOption = OrderPriceOption.InBuild;
                    stock.EffectiveOption = OrderPriceOption.WithBoard;
                    stock.CameFromBundleLoss = true;
                    stock.BaseReasons.Add(CartChangeReason.BundleConditionLost);
                }
                else
                {
                    removed.Add(new CartRemovedLineView(stock.Item.Code, stock.Item.ModelName, OrderPriceOption.InBuild,
                        stock.Request.RequestedQuantity, CartChangeReason.RemovedBundleOnly));
                    continue;
                }
            }
            else if (!stock.RequestedInBuild && !stock.Offered.Allows(stock.EffectiveOption))
            {
                string? fallback = stock.Offered.Allows(OrderPriceOption.Alone)
                    ? OrderPriceOption.Alone
                    : stock.Offered.Allows(OrderPriceOption.WithBoard)
                        ? OrderPriceOption.WithBoard
                        : usesBuildPrice ? OrderPriceOption.InBuild : null;
                if (fallback is null)
                {
                    removed.Add(new CartRemovedLineView(stock.Item.Code, stock.Item.ModelName, stock.EffectiveOption,
                        stock.Request.RequestedQuantity, CartChangeReason.RemovedOptionUnavailable));
                    continue;
                }
                stock.PreviousOption = stock.EffectiveOption;
                stock.EffectiveOption = fallback;
                stock.BaseReasons.Add(CartChangeReason.PriceOptionChanged);
            }
            survivingBeforeWithBoard.Add(stock);
        }

        // Count qualifying motherboards (1:1 capacity for WithBoard beneficiaries; motherboards themselves using WithBoard do not self-qualify).
        var qualifyingBoardCount = survivingBeforeWithBoard
            .OfType<StockCandidate>()
            .Where(c => c.EffectiveOption != OrderPriceOption.WithBoard
                && c.Item.CategoryId is Guid cid
                && policy.BuildPrice.BoardCategoryIds.Contains(cid))
            .Sum(c => c.Quantity);

        var remainingBoards = qualifyingBoardCount;
        var withBoardConditionLost = false;
        var resolvedEntries = new List<object>(survivingBeforeWithBoard.Count);

        foreach (var entry in survivingBeforeWithBoard)
        {
            if (entry is BuildCandidate)
            {
                resolvedEntries.Add(entry);
                continue;
            }

            var stock = (StockCandidate)entry;
            if (stock.EffectiveOption != OrderPriceOption.WithBoard)
            {
                resolvedEntries.Add(new ResolvedStockSlice
                {
                    Source = stock,
                    Quantity = stock.Quantity,
                    RequestedQuantity = stock.Request.RequestedQuantity,
                    EffectiveOption = stock.EffectiveOption,
                    PreviousOption = stock.PreviousOption,
                    QuantityReduced = stock.QuantityReduced,
                    Reasons = [.. stock.BaseReasons]
                });
                continue;
            }

            var coveredQty = Math.Min(stock.Quantity, remainingBoards);
            var uncoveredQty = stock.Quantity - coveredQty;
            remainingBoards -= coveredQty;
            var droppedByStock = stock.Request.RequestedQuantity - stock.Quantity;
            var uncoveredSurvivesAlone = uncoveredQty > 0 && stock.Offered.Allows(OrderPriceOption.Alone);
            // Preserve stock-cap reduction (QuantityReduced + original RequestedQuantity sum) across partial splits without doubling Quantity:
            // - When both covered (WithBoard) and uncovered (Alone) survive, attach droppedByStock to the uncovered slice so it carries both reasons cleanly.
            // - When uncovered units are removed (Alone disabled) and a covered slice survives, attach droppedByStock to the surviving covered slice.
            var attachDropToCovered = uncoveredQty == 0 || !uncoveredSurvivesAlone;

            if (coveredQty > 0)
            {
                resolvedEntries.Add(new ResolvedStockSlice
                {
                    Source = stock,
                    Quantity = coveredQty,
                    RequestedQuantity = attachDropToCovered ? coveredQty + droppedByStock : coveredQty,
                    EffectiveOption = OrderPriceOption.WithBoard,
                    PreviousOption = stock.PreviousOption,
                    QuantityReduced = attachDropToCovered && stock.QuantityReduced,
                    Reasons = [.. stock.BaseReasons]
                });
            }

            if (uncoveredQty > 0)
            {
                if (uncoveredSurvivesAlone)
                {
                    withBoardConditionLost = true;
                    var reasons = new List<string>(stock.BaseReasons);
                    if (!reasons.Contains(CartChangeReason.WithBoardConditionLost))
                        reasons.Add(CartChangeReason.WithBoardConditionLost);
                    resolvedEntries.Add(new ResolvedStockSlice
                    {
                        Source = stock,
                        Quantity = uncoveredQty,
                        RequestedQuantity = uncoveredQty + droppedByStock,
                        EffectiveOption = OrderPriceOption.Alone,
                        PreviousOption = stock.PreviousOption ?? OrderPriceOption.WithBoard,
                        QuantityReduced = stock.QuantityReduced,
                        Reasons = reasons
                    });
                }
                else
                {
                    // OBS-02: if the item only reached WithBoard as a temporary fallback after losing InBuild and is removed as RemovedBundleOnly,
                    // do not falsely raise withBoardConditionLost when no WithBoard condition was ever requested or partially lost.
                    if (!stock.CameFromBundleLoss)
                        withBoardConditionLost = true;
                    var removeReason = stock.CameFromBundleLoss
                        ? CartChangeReason.RemovedBundleOnly
                        : CartChangeReason.RemovedWithBoardOnly;
                    var removePrevOption = stock.CameFromBundleLoss
                        ? OrderPriceOption.InBuild
                        : OrderPriceOption.WithBoard;
                    removed.Add(new CartRemovedLineView(
                        stock.Item.Code,
                        stock.Item.ModelName,
                        removePrevOption,
                        coveredQty == 0 ? stock.Request.RequestedQuantity : uncoveredQty,
                        removeReason));
                }
            }
        }

        // Pass 3: Build synthetic OrderItems so FIFO unit resolution, per-unit offer floors, and coupon evaluation match Checkout 100%.
        var syntheticItems = new List<OrderItem>(resolvedEntries.Count);
        var entryToSynthetic = new Dictionary<object, OrderItem>(ReferenceEqualityComparer.Instance);
        foreach (var entry in resolvedEntries)
        {
            if (entry is BuildCandidate buildEntry)
            {
                var orig = decimal.Round(buildEntry.Assembly.SalePrice, 2);
                var syn = new OrderItem
                {
                    Id = Guid.CreateVersion7(),
                    Name = buildEntry.Assembly.PublicTitleAr ?? buildEntry.Assembly.PublicTitleEn ?? buildEntry.Assembly.Name,
                    Code = buildEntry.Assembly.Code,
                    Quantity = buildEntry.Quantity,
                    AssemblyId = buildEntry.Assembly.Id,
                    UnitPrice = orig,
                    LineTotal = decimal.Round(orig * buildEntry.Quantity, 2),
                    DiscountAmount = 0m,
                    OriginalUnitPrice = orig
                };
                syntheticItems.Add(syn);
                entryToSynthetic[entry] = syn;
            }
            else if (entry is ResolvedStockSlice slice)
            {
                var prices = StockItemRules.Prices(slice.Source.Item.Price, slice.Source.Item.WithBoardExtra, slice.Source.Item.AloneExtra);
                var orig = PriceOf(prices, slice.EffectiveOption);
                var syn = new OrderItem
                {
                    Id = Guid.CreateVersion7(),
                    Name = slice.Source.Item.ModelName,
                    Code = slice.Source.Item.Code,
                    Quantity = slice.Quantity,
                    StockItemId = slice.Source.Item.Id,
                    UnitPrice = orig,
                    LineTotal = decimal.Round(orig * slice.Quantity, 2),
                    DiscountAmount = 0m,
                    OriginalUnitPrice = orig
                };
                syntheticItems.Add(syn);
                entryToSynthetic[entry] = syn;
            }
        }

        var unitPlans = syntheticItems.Count == 0
            ? new Dictionary<OrderItem, LineUnitPlan>(ReferenceEqualityComparer.Instance)
            : await OrderDrafting.ResolveExpectedUnitsAsync(db, syntheticItems, cancellationToken);
        var appliedOffers = new Dictionary<OrderItem, AppliedOfferSnapshot>(ReferenceEqualityComparer.Instance);

        var evaluatedLines = new List<CartEvaluatedLineView>(resolvedEntries.Count);
        foreach (var entry in resolvedEntries)
        {
            var syn = entryToSynthetic[entry];
            unitPlans.TryGetValue(syn, out var plan);

            if (entry is BuildCandidate buildEntry)
            {
                var assembly = buildEntry.Assembly;
                var originalUnit = syn.UnitPrice;
                var offer = policy.OfferForAssembly?.Invoke(assembly.Id);
                var effectiveOffer = ResolveCartOfferPrice(syn, plan, offer, out var snapshot);
                if (effectiveOffer is decimal effBuild && snapshot is not null)
                {
                    var disc = decimal.Round((originalUnit - effBuild) * buildEntry.Quantity, 2);
                    syn.DiscountAmount = disc;
                    syn.OfferUnitPrice = effBuild;
                    syn.OfferDiscountAmount = disc;
                    syn.OfferId = snapshot.OfferId != Guid.Empty ? snapshot.OfferId : null;
                    appliedOffers[syn] = snapshot;
                }

                var unitPrice = effectiveOffer ?? originalUnit;
                var offerDiscount = effectiveOffer is decimal eff ? decimal.Round((originalUnit - eff) * buildEntry.Quantity, 2) : (decimal?)null;
                var reasons = new List<string>();
                if (buildEntry.QuantityReduced) reasons.Add(CartChangeReason.QuantityReduced);
                var priceChanged = false;
                if (buildEntry.Request.ExpectedUnitPrice is decimal exp && exp != unitPrice)
                {
                    priceChanged = true;
                    reasons.Add(CartChangeReason.PriceChanged);
                    if (effectiveOffer is not null && unitPrice < exp) reasons.Add(CartChangeReason.OfferApplied);
                }
                evaluatedLines.Add(new CartEvaluatedLineView(
                    Kind: "Build",
                    Code: assembly.Code,
                    Slug: null,
                    ModelName: assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name,
                    Condition: null,
                    WarrantyLabel: assembly.WarrantyLabel,
                    ThumbnailStorageKey: assembly.Photos.FirstOrDefault()?.ThumbnailStorageKey,
                    PriceOption: OrderPriceOption.InBuild,
                    PreviousPriceOption: null,
                    Quantity: buildEntry.Quantity,
                    RequestedQuantity: buildEntry.Request.RequestedQuantity,
                    MaxQuantity: buildEntry.CopiesAvailable,
                    UnitPrice: unitPrice,
                    PreviousUnitPrice: priceChanged ? buildEntry.Request.ExpectedUnitPrice : null,
                    OriginalUnitPrice: originalUnit,
                    OfferUnitPrice: effectiveOffer,
                    OfferDiscountAmount: offerDiscount,
                    OfferId: effectiveOffer is not null ? offer!.OfferId : null,
                    OfferEndsAtUtc: effectiveOffer is not null ? offer!.EndsAtUtc : null,
                    LineTotal: decimal.Round(unitPrice * buildEntry.Quantity, 2),
                    OfferedPriceOptions: [OrderPriceOption.InBuild],
                    PriceChanged: priceChanged,
                    Reasons: reasons));
                continue;
            }

            var slice = (ResolvedStockSlice)entry;
            var stock = slice.Source;
            var reasonsList = new List<string>(slice.Reasons);
            var previousOption = slice.PreviousOption;
            var effectiveOption = slice.EffectiveOption;

            if (previousOption is null && stock.Request.ExpectedPriceOption is string expOpt && expOpt != effectiveOption)
            {
                previousOption = expOpt;
                reasonsList.Add(CartChangeReason.PriceOptionChanged);
            }
            if (slice.QuantityReduced) reasonsList.Add(CartChangeReason.QuantityReduced);

            var prices = StockItemRules.Prices(stock.Item.Price, stock.Item.WithBoardExtra, stock.Item.AloneExtra);
            var originalUnitPrice = syn.UnitPrice;
            var activeOffer = policy.OfferForStockItem?.Invoke(stock.Item.Id, stock.Item.ProductId);
            var effectiveOfferPrice = ResolveCartOfferPrice(syn, plan, activeOffer, out var stockSnapshot);
            if (effectiveOfferPrice is decimal effStock && stockSnapshot is not null)
            {
                var disc = decimal.Round((originalUnitPrice - effStock) * slice.Quantity, 2);
                syn.DiscountAmount = disc;
                syn.OfferUnitPrice = effStock;
                syn.OfferDiscountAmount = disc;
                syn.OfferId = stockSnapshot.OfferId != Guid.Empty ? stockSnapshot.OfferId : null;
                appliedOffers[syn] = stockSnapshot;
            }

            var finalUnitPrice = effectiveOfferPrice ?? originalUnitPrice;
            var offerDiscountAmount = effectiveOfferPrice is decimal off
                ? decimal.Round((originalUnitPrice - off) * slice.Quantity, 2)
                : (decimal?)null;

            bool isPriceChanged;
            decimal? previousUnitPrice = null;
            if (stock.Request.ExpectedUnitPrice is decimal expectedUnit)
            {
                isPriceChanged = expectedUnit != finalUnitPrice;
                if (isPriceChanged) previousUnitPrice = expectedUnit;
            }
            else if (previousOption is not null)
            {
                var prevShown = PriceOf(prices, previousOption);
                var prevOffer = activeOffer is not null && plan is not null
                    ? ResolveCartOfferPriceForShown(syn.Quantity, prevShown, plan, activeOffer)
                    : null;
                var prevEffective = prevOffer ?? prevShown;
                isPriceChanged = prevEffective != finalUnitPrice;
                if (isPriceChanged) previousUnitPrice = prevEffective;
            }
            else
            {
                isPriceChanged = false;
            }

            if (isPriceChanged)
            {
                reasonsList.Add(CartChangeReason.PriceChanged);
                if (effectiveOfferPrice is not null && previousUnitPrice is decimal prev && finalUnitPrice < prev)
                    reasonsList.Add(CartChangeReason.OfferApplied);
            }

            var resolvedLabels = policy.PriceLabelsForItem?.Invoke(stock.Item.CategoryId, stock.Item.PriceLabels);

            evaluatedLines.Add(new CartEvaluatedLineView(
                Kind: "Item",
                Code: stock.Item.Code,
                Slug: stock.Item.Slug,
                ModelName: stock.Item.ModelName,
                Condition: stock.Item.Condition,
                WarrantyLabel: stock.Item.WarrantyLabel,
                ThumbnailStorageKey: stock.Item.Photos.FirstOrDefault()?.ThumbnailStorageKey,
                PriceOption: effectiveOption,
                PreviousPriceOption: previousOption,
                Quantity: slice.Quantity,
                RequestedQuantity: slice.RequestedQuantity,
                MaxQuantity: stock.DisplayedAvailable,
                UnitPrice: finalUnitPrice,
                PreviousUnitPrice: previousUnitPrice,
                OriginalUnitPrice: originalUnitPrice,
                OfferUnitPrice: effectiveOfferPrice,
                OfferDiscountAmount: offerDiscountAmount,
                OfferId: effectiveOfferPrice is not null ? activeOffer!.OfferId : null,
                OfferEndsAtUtc: effectiveOfferPrice is not null ? activeOffer!.EndsAtUtc : null,
                LineTotal: decimal.Round(finalUnitPrice * slice.Quantity, 2),
                OfferedPriceOptions: stock.Offered.Names,
                PriceChanged: isPriceChanged,
                Reasons: reasonsList,
                PriceLabels: resolvedLabels));
        }

        // Pass 4: Totals, read-only line-level coupon evaluation (offer-stacking + cost floor + phone/account identity), phone-change invalidation, and shipping.
        var originalSubtotal = evaluatedLines.Sum(l => decimal.Round(l.OriginalUnitPrice * l.Quantity, 2));
        var offerDiscountTotal = evaluatedLines.Sum(l => l.OfferDiscountAmount ?? 0m);
        var itemsSubtotalBeforeCoupon = evaluatedLines.Sum(l => l.LineTotal);
        var meetsMinimumOrder = itemsSubtotalBeforeCoupon >= policy.MinimumOrder;

        CouponCheckView? couponView = null;
        if (!string.IsNullOrWhiteSpace(request.CouponCode))
        {
            var eval = await CouponRedemption.EvaluateOnLinesAsync(db, request.CouponCode, request.Phone,
                policy.CustomerUserAccountId, syntheticItems, unitPlans, appliedOffers, now, cancellationToken);
            couponView = eval.View;
        }
        var couponDiscount = couponView?.Discount ?? 0m;
        var subtotal = decimal.Round(itemsSubtotalBeforeCoupon - couponDiscount, 2);

        ShippingRate? shipping = fulfillment == OrderFulfillment.Pickup
            ? new ShippingRate(0m, null)
            : policy.ShippingFor?.Invoke(subtotal);
        decimal? deliveryFee = shipping?.Fee;
        string? deliveryTime = shipping?.DeliveryTime;
        decimal? freeShippingRemaining = policy.FreeShippingMinimum is decimal freeMin
            ? Math.Max(0m, decimal.Round(freeMin - subtotal, 2))
            : null;
        var total = decimal.Round(subtotal + (deliveryFee ?? 0m), 2);
        var upfrontAmount = fulfillment == OrderFulfillment.Delivery && deliveryFee is decimal fee
            ? (policy.UpfrontFor?.Invoke(subtotal, fee) ?? 0m)
            : 0m;
        var depositAmount = fulfillment == OrderFulfillment.Delivery && deliveryFee is decimal
            ? Math.Min(policy.DepositFor?.Invoke(subtotal) ?? 0m, upfrontAmount)
            : 0m;

        var evaluatedPhone = OrderRules.TryPhone(request.Phone);
        var previousPhone = OrderRules.TryPhone(request.PreviousPhone);
        var phoneChanged = (!string.IsNullOrWhiteSpace(request.PreviousPhone) || previousPhone is not null)
            && !string.Equals(previousPhone, evaluatedPhone, StringComparison.Ordinal);
        var couponCodeChanged = !string.IsNullOrWhiteSpace(request.ExpectedCouponCode)
            && !string.Equals(CouponRules.TryCode(request.ExpectedCouponCode), CouponRules.TryCode(request.CouponCode), StringComparison.Ordinal);
        var couponDiscountChanged = request.ExpectedCouponDiscount is decimal expCoupon && expCoupon != couponDiscount;
        var subtotalChanged = request.ExpectedSubtotal is decimal expSub && expSub != subtotal;
        var couponChanged = !string.IsNullOrWhiteSpace(request.CouponCode)
            && (phoneChanged || couponCodeChanged || couponDiscountChanged || (couponView?.Problem is not null && request.ExpectedCouponDiscount is > 0m));
        var couponChangeReason = couponChanged
            ? (couponView?.Problem ?? (couponDiscountChanged ? "DiscountUpdated" : "ReevaluatedForPhone"))
            : null;

        var lineOrRuleChanges = removed.Count > 0
            || bundleConditionLost
            || withBoardConditionLost
            || evaluatedLines.Any(l => l.PriceChanged || l.Reasons.Count > 0);
        var hasChanges = lineOrRuleChanges || couponChanged || subtotalChanged;
        var requiresCustomerConfirmation = lineOrRuleChanges || subtotalChanged || couponDiscountChanged || (couponChanged && couponView?.Problem is not null);
        var canCheckout = evaluatedLines.Count > 0 && meetsMinimumOrder;

        return new CartEvaluationView(
            Lines: evaluatedLines,
            RemovedLines: removed,
            UsesBuildPrice: usesBuildPrice,
            BundleConditionLost: bundleConditionLost,
            OriginalSubtotal: originalSubtotal,
            OfferDiscountTotal: offerDiscountTotal,
            ItemsSubtotalBeforeCoupon: itemsSubtotalBeforeCoupon,
            Coupon: couponView,
            CouponDiscount: couponDiscount,
            Subtotal: subtotal,
            MinimumOrder: policy.MinimumOrder,
            MeetsMinimumOrder: meetsMinimumOrder,
            DeliveryFee: deliveryFee,
            DeliveryTime: deliveryTime,
            FreeShippingMinimum: policy.FreeShippingMinimum,
            FreeShippingRemaining: freeShippingRemaining,
            Total: total,
            UpfrontAmount: upfrontAmount,
            DepositAmount: depositAmount,
            HasChanges: hasChanges,
            RequiresCustomerConfirmation: requiresCustomerConfirmation,
            CanCheckout: canCheckout,
            EvaluatedAtUtc: now,
            WithBoardConditionLost: withBoardConditionLost,
            QualifyingBoardCount: qualifyingBoardCount,
            EvaluatedPhone: evaluatedPhone,
            CouponChanged: couponChanged,
            CouponChangeReason: couponChangeReason);
    }

    private static decimal? ResolveCartOfferPrice(OrderItem syn, LineUnitPlan? plan, CartActiveOffer? offer, out AppliedOfferSnapshot? snapshot)
    {
        snapshot = null;
        if (offer is null || plan is null) return null;
        var resolved = ResolveCartOfferPriceForShown(syn.Quantity, syn.UnitPrice, plan, offer);
        if (resolved is null) return null;
        snapshot = new AppliedOfferSnapshot(offer.OfferId, string.Empty, string.Empty, resolved.Value, offer.EndsAtUtc, offer.AllowBelowCost, offer.ApprovedUnitIds, offer.ApprovedUnitMaxCosts);
        return resolved;
    }

    private static bool IsCartUnitBelowCostApproved(CartActiveOffer offer, Guid unitId, decimal liveCost) =>
        offer.AllowBelowCost
        && offer.ApprovedUnitIds is not null
        && offer.ApprovedUnitIds.Contains(unitId)
        && (offer.ApprovedUnitMaxCosts is null
            || (offer.ApprovedUnitMaxCosts.TryGetValue(unitId, out var maxCost) && liveCost <= maxCost));

    private static decimal? ResolveCartOfferPriceForShown(int quantity, decimal shownUnitPrice, LineUnitPlan plan, CartActiveOffer offer)
    {
        var offerPrice = decimal.Round(offer.OfferPrice, 2);
        if (offerPrice <= 0m || offerPrice >= shownUnitPrice) return null;
        if (plan.Units.Count == 0) return null;
        if (plan.EqualUnits)
        {
            if (plan.Units.Count != quantity) return null;
            foreach (var unit in plan.Units)
            {
                if (offerPrice >= unit.AcquisitionCost) continue;
                if (!IsCartUnitBelowCostApproved(offer, unit.Id, unit.AcquisitionCost))
                    return null;
            }
            return offerPrice;
        }
        var totalCost = decimal.Round(plan.Units.Sum(u => u.AcquisitionCost), 2);
        if (offerPrice >= totalCost)
        {
            if (plan.Percents.Count == plan.Units.Count)
            {
                var allocated = AllocationMath.AllocateAmount(offerPrice, plan.Percents);
                var allCovered = true;
                for (var k = 0; k < plan.Units.Count; k++)
                    if (allocated[k] < plan.Units[k].AcquisitionCost) { allCovered = false; break; }
                if (allCovered) return offerPrice;
            }
            else
            {
                return offerPrice;
            }
        }
        return offer.AllowBelowCost && offer.ApprovedUnitIds is not null && plan.Units.All(u => IsCartUnitBelowCostApproved(offer, u.Id, u.AcquisitionCost))
            ? offerPrice
            : null;
    }

    private static string? ParseOptionalPriceOption(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        return raw.Trim() switch
        {
            OrderPriceOption.Alone => OrderPriceOption.Alone,
            OrderPriceOption.WithBoard => OrderPriceOption.WithBoard,
            OrderPriceOption.InBuild => OrderPriceOption.InBuild,
            _ => throw new RetailException(400, "Price option must be Alone, WithBoard or InBuild.")
        };
    }

    private static decimal PriceOf(StockItemPrices prices, string option) => option switch
    {
        OrderPriceOption.Alone => prices.Alone,
        OrderPriceOption.WithBoard => prices.WithBoard,
        _ => prices.InBuild
    };
}
