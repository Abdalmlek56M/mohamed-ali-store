using System.Security.Cryptography;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

internal sealed record LineUnitInfo(
    Guid Id,
    decimal AcquisitionCost,
    Guid? PartnerId,
    decimal? PartnerPercentOverride,
    bool HasSerial);

internal sealed record LineUnitPlan(
    bool EqualUnits,
    IReadOnlyList<LineUnitInfo> Units,
    IReadOnlyList<decimal> Percents);

internal sealed record PricedLinesResult(
    List<OrderItem> Items,
    Dictionary<OrderItem, LineUnitPlan> Units,
    Dictionary<OrderItem, AppliedOfferSnapshot> AppliedOffers);

/// <summary>Prices order lines from stock items and builds and starts a new order; shared by checkout and POS.</summary>
internal static class OrderDrafting
{
    public const string BelowMinimumPriceMessage = "The final price is below the allowed minimum price.";

    /// <summary>
    /// Online: only published items/builds at their shown price; the in-build price only for a builder build that qualifies
    /// (<see cref="OrderRules.EnsureBuildPrice"/>). Store: hidden items too, any price option, auto-applied eligible official offers
    /// when no manual sale price is entered, or a free manual sale price per line, and split build sales.
    /// </summary>
    public static async Task<List<OrderItem>> PriceLinesAsync(RetailDbContext db, IReadOnlyList<OrderLineRequest>? lines, string channel,
        BuildPriceRule? buildPrice, CancellationToken cancellationToken, DateTimeOffset now, PriceOptionRule? priceOptions = null,
        Func<Guid, Guid?, decimal?>? offerPriceForStockItem = null, Func<Guid, decimal?>? offerPriceForAssembly = null,
        Func<Guid, Guid?, AppliedOfferSnapshot?>? offerForStockItem = null, Func<Guid, AppliedOfferSnapshot?>? offerForAssembly = null) =>
        (await PriceLinesWithUnitsAsync(db, lines, channel, buildPrice, cancellationToken, now, priceOptions,
            offerPriceForStockItem, offerPriceForAssembly, offerForStockItem, offerForAssembly)).Items;

    public static async Task<PricedLinesResult> PriceLinesWithUnitsAsync(RetailDbContext db, IReadOnlyList<OrderLineRequest>? lines, string channel,
        BuildPriceRule? buildPrice, CancellationToken cancellationToken, DateTimeOffset now, PriceOptionRule? priceOptions = null,
        Func<Guid, Guid?, decimal?>? offerPriceForStockItem = null, Func<Guid, decimal?>? offerPriceForAssembly = null,
        Func<Guid, Guid?, AppliedOfferSnapshot?>? offerForStockItem = null, Func<Guid, AppliedOfferSnapshot?>? offerForAssembly = null)
    {
        if (lines is null || lines.Count is < 1 or > OrderRules.MaxLines)
            throw new RetailException(400, $"An order needs between 1 and {OrderRules.MaxLines} lines.");
        var store = channel == OrderChannel.Store;
        var items = new List<OrderItem>();
        var candidateOffers = new Dictionary<OrderItem, AppliedOfferSnapshot>(ReferenceEqualityComparer.Instance);
        var inBuildCategories = new List<Guid?>();
        var stockOptionRows = new List<(Guid? CategoryId, string Option, int Quantity)>();
        var stockDemand = new Dictionary<Guid, int>();
        var stockCap = new Dictionary<Guid, (int Available, string Code)>();
        var physicalAssemblyCount = new Dictionary<Guid, int>();
        var displayAssemblyDemand = new Dictionary<Guid, int>();
        foreach (var requested in lines)
        {
            var line = await ResolveCodeAsync(db, requested, cancellationToken);
            if ((line.StockItemId is null) == (line.AssemblyId is null))
                throw new RetailException(400, "Each order line needs either a stock item or a build.");
            if (line.AssemblyId is Guid assemblyId)
            {
                items.AddRange(await PriceBuildAsync(db, assemblyId, line, store, now, offerPriceForAssembly, offerForAssembly,
                    candidateOffers, stockDemand, stockCap, physicalAssemblyCount, displayAssemblyDemand, cancellationToken));
            }
            else
            {
                items.Add(await PriceStockItemAsync(db, line.StockItemId!.Value, line, store, now, inBuildCategories, stockOptionRows,
                    priceOptions, offerPriceForStockItem, offerForStockItem, candidateOffers, stockDemand, stockCap, cancellationToken));
            }
        }
        if (!store && inBuildCategories.Count > 0) OrderRules.EnsureBuildPrice(inBuildCategories, buildPrice);
        if (!store)
        {
            var withBoardUnits = stockOptionRows.Where(row => row.Option == OrderPriceOption.WithBoard).Sum(row => row.Quantity);
            if (withBoardUnits > 0)
            {
                var qualifyingBoardUnits = buildPrice is null
                    ? 0
                    : stockOptionRows
                        .Where(row => row.Option != OrderPriceOption.WithBoard
                            && row.CategoryId is Guid cid
                            && buildPrice.BoardCategoryIds.Contains(cid))
                        .Sum(row => row.Quantity);
                OrderRules.EnsureWithBoardPrice(withBoardUnits, qualifyingBoardUnits, buildPrice);
            }
        }
        if (items.Where(item => item.UnitId is not null).GroupBy(item => item.UnitId).Any(group => group.Count() > 1))
            throw new RetailException(400, "A part is listed twice.");
        foreach (var (stockItemId, totalQty) in stockDemand)
        {
            if (stockCap.TryGetValue(stockItemId, out var cap) && totalQty > cap.Available)
                throw new RetailException(409, $"Only {cap.Available} of {cap.Code} are available.");
        }
        foreach (var (_, count) in physicalAssemblyCount)
        {
            if (count > 1)
                throw new RetailException(409, "The selected build is no longer available in that quantity.");
        }

        var unitPlans = await ResolveExpectedUnitsAsync(db, items, cancellationToken);
        var appliedOffers = new Dictionary<OrderItem, AppliedOfferSnapshot>(ReferenceEqualityComparer.Instance);
        foreach (var item in items)
        {
            if (!candidateOffers.TryGetValue(item, out var candidate)) continue;
            if (!unitPlans.TryGetValue(item, out var plan)) continue;
            if (!IsOfferEligibleForUnits(item, plan, candidate)) continue;
            ApplyOfficialOffer(item, candidate, now);
            appliedOffers[item] = candidate;
        }
        return new PricedLinesResult(items, unitPlans, appliedOffers);
    }

    /// <summary>A line named by its public code gets the id of that stock item (<c>MA-…</c>) or build (<c>BLD-…</c>).</summary>
    private static async Task<OrderLineRequest> ResolveCodeAsync(RetailDbContext db, OrderLineRequest line, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(line.Code)) return line;
        if (line.StockItemId is not null || line.AssemblyId is not null)
            throw new RetailException(400, "An order line names its item by id or by code, not both.");
        if (PublicCode.TryNormalize(line.Code, PublicCode.Build, out var buildCode))
        {
            var assemblyId = await db.Assemblies.AsNoTracking().Where(assembly => assembly.Code == buildCode)
                .Select(assembly => (Guid?)assembly.Id).SingleOrDefaultAsync(cancellationToken);
            return line with { AssemblyId = assemblyId ?? throw Unavailable(), Code = null };
        }
        if (!PublicCode.TryNormalize(line.Code, PublicCode.StockItem, out var itemCode))
            throw new RetailException(400, "An order line code must be an MA or BLD code.");
        var stockItemId = await db.StockItems.AsNoTracking().Where(item => item.Code == itemCode)
            .Select(item => (Guid?)item.Id).SingleOrDefaultAsync(cancellationToken);
        return line with { StockItemId = stockItemId ?? throw Unavailable(), Code = null };
    }

    private static RetailException Unavailable() => new(409, "An item in the order is no longer available.");

    private static async Task<OrderItem> PriceStockItemAsync(RetailDbContext db, Guid stockItemId, OrderLineRequest line, bool store,
        DateTimeOffset now, List<Guid?> inBuildCategories, List<(Guid? CategoryId, string Option, int Quantity)> stockOptionRows,
        PriceOptionRule? priceOptions, Func<Guid, Guid?, decimal?>? offerPriceForStockItem,
        Func<Guid, Guid?, AppliedOfferSnapshot?>? offerForStockItem,
        Dictionary<OrderItem, AppliedOfferSnapshot> candidateOffers,
        Dictionary<Guid, int> stockDemand, Dictionary<Guid, (int Available, string Code)> stockCap, CancellationToken cancellationToken)
    {
        if (line.Quantity is < 1 or > OrderRules.MaxLines) throw new RetailException(400, "Line quantity must be between 1 and 50.");
        var query = db.StockItems.AsNoTracking().Where(item => item.Id == stockItemId);
        if (!store)
        {
            query = query.Where(StockItemRules.PublishedFilter)
                .Where(item => (item.PublishAtUtc == null || item.PublishAtUtc <= now)
                    && (item.UnpublishAtUtc == null || item.UnpublishAtUtc > now));
        }
        var row = await query.Select(item => new
            {
                Item = item,
                Available = item.Units.Count(unit => unit.Status == UnitStatus.Available)
            }).SingleOrDefaultAsync(cancellationToken)
            ?? throw new RetailException(409, "An item in the order is no longer available.");
        var available = store ? row.Available : StockItemRules.DisplayedAvailable(row.Available, row.Item.MaxDisplayedCount);
        if (available < line.Quantity) throw new RetailException(409, $"Only {available} of {row.Item.Code} are available.");
        stockDemand[stockItemId] = stockDemand.GetValueOrDefault(stockItemId) + line.Quantity;
        stockCap[stockItemId] = (available, row.Item.Code);
        var prices = StockItemRules.Prices(row.Item.Price, row.Item.WithBoardExtra, row.Item.AloneExtra);
        // Online, the item (or else its category) decides which prices exist; with none named the customer gets its first one. The store (POS) is free.
        var offered = store ? PriceOptionSet.All : (priceOptions ?? PriceOptionRule.Open).ForItem(row.Item.CategoryId,
            StockItemRules.OwnPriceOptions(row.Item.OffersAlone, row.Item.OffersWithBoard, row.Item.OffersInBuild));
        var option = string.IsNullOrWhiteSpace(line.PriceOption) ? offered.Default : line.PriceOption.Trim();
        var shown = option switch
        {
            OrderPriceOption.Alone => prices.Alone,
            OrderPriceOption.WithBoard => prices.WithBoard,
            OrderPriceOption.InBuild => prices.InBuild,
            _ => throw new RetailException(400, "Price option must be Alone, WithBoard or InBuild.")
        };
        // An in-build price is only ever accepted with a processor and a board in the order (EnsureBuildPrice), so it is not blocked here.
        if (option != OrderPriceOption.InBuild && !offered.Allows(option))
            throw new RetailException(400, "This price option is not offered for the item.");
        if (option == OrderPriceOption.InBuild) inBuildCategories.Add(row.Item.CategoryId);
        stockOptionRows.Add((row.Item.CategoryId, option, line.Quantity));
        var manualPrice = store ? line.SalePrice : null;
        var item = Line(row.Item.ModelName, row.Item.Code, row.Item.Photos.FirstOrDefault()?.ThumbnailStorageKey, line.Quantity, shown,
            manualPrice, stockItemId, null, null);
        // P05-DEC-01: Auto-apply official offers online AND in POS when no manual sale price override was supplied.
        if (manualPrice is null)
        {
            var richOffer = offerForStockItem?.Invoke(stockItemId, row.Item.ProductId);
            var candidateOfferPrice = richOffer?.OfferPrice ?? offerPriceForStockItem?.Invoke(stockItemId, row.Item.ProductId);
            if (candidateOfferPrice is decimal offerPrice && offerPrice > 0m && offerPrice < shown)
            {
                candidateOffers[item] = richOffer is not null
                    ? richOffer with { OfferPrice = decimal.Round(offerPrice, 2) }
                    : new AppliedOfferSnapshot(Guid.Empty, string.Empty, string.Empty, decimal.Round(offerPrice, 2));
            }
        }
        return item;
    }

    private static async Task<IEnumerable<OrderItem>> PriceBuildAsync(RetailDbContext db, Guid assemblyId, OrderLineRequest line, bool store,
        DateTimeOffset now, Func<Guid, decimal?>? offerPriceForAssembly, Func<Guid, AppliedOfferSnapshot?>? offerForAssembly,
        Dictionary<OrderItem, AppliedOfferSnapshot> candidateOffers, Dictionary<Guid, int> stockDemand,
        Dictionary<Guid, (int Available, string Code)> stockCap, Dictionary<Guid, int> physicalAssemblyCount,
        Dictionary<Guid, int> displayAssemblyDemand, CancellationToken cancellationToken)
    {
        if (line.Quantity != 1) throw new RetailException(400, "A build line sells one build.");
        var assembly = await db.Assemblies.AsNoTracking().WithUnits().SingleOrDefaultAsync(a => a.Id == assemblyId, cancellationToken);
        var withinWindow = assembly is not null
            && (assembly.PublishAtUtc is null || assembly.PublishAtUtc <= now)
            && (assembly.UnpublishAtUtc is null || assembly.UnpublishAtUtc > now);
        var sellable = assembly is not null && ((assembly.Status == AssemblyStatus.Published && (store || withinWindow)) || (store && assembly.Status == AssemblyStatus.Draft));
        if (!sellable) throw new RetailException(409, "The selected build is no longer available.");
        var photo = assembly!.Photos.FirstOrDefault()?.ThumbnailStorageKey;
        if (assembly.StockMode == AssemblyStockMode.DisplayOnly)
        {
            if (line.Parts is { Count: > 0 })
                throw new RetailException(409, "Display-only builds are sold as a whole; add individual parts from stock instead.");
            if (assembly.PlannedParts.Count == 0 || assembly.PlannedParts.Any(p => p.StockItemId is null))
                throw new RetailException(409, "The selected build is no longer available.");
            var stockIds = assembly.PlannedParts.Select(p => p.StockItemId!.Value).Distinct().ToList();
            var unitStats = await db.Units.AsNoTracking()
                .Where(u => stockIds.Contains(u.StockItemId) && u.Status == UnitStatus.Available)
                .GroupBy(u => u.StockItemId)
                .Select(g => new { StockItemId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.StockItemId, cancellationToken);
            var stockMeta = await db.StockItems.AsNoTracking()
                .Where(s => stockIds.Contains(s.Id))
                .Select(s => new { s.Id, s.Code, s.MaxDisplayedCount })
                .ToDictionaryAsync(x => x.Id, cancellationToken);
            var counts = stockIds.ToDictionary(
                id => id,
                id =>
                {
                    var raw = unitStats.TryGetValue(id, out var st) ? st.Count : 0;
                    return store ? raw : StockItemRules.DisplayedAvailable(raw, stockMeta.TryGetValue(id, out var m) ? m.MaxDisplayedCount : null);
                });
            displayAssemblyDemand[assemblyId] = displayAssemblyDemand.GetValueOrDefault(assemblyId) + 1;
            if (AssemblyService.ComputeDisplayAvailableCopies(assembly, counts) < displayAssemblyDemand[assemblyId])
                throw new RetailException(409, "One or more parts in this build are currently out of stock.");
            foreach (var part in assembly.PlannedParts)
            {
                var sid = part.StockItemId!.Value;
                stockDemand[sid] = stockDemand.GetValueOrDefault(sid) + 1;
                if (!stockCap.ContainsKey(sid))
                    stockCap[sid] = (counts.GetValueOrDefault(sid), stockMeta.TryGetValue(sid, out var m) ? m.Code : assembly.Code);
            }
            var manualPrice = store ? line.SalePrice : null;
            var displayItem = Line(assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name, assembly.Code, photo, 1, assembly.SalePrice,
                manualPrice, null, assemblyId, null);
            if (manualPrice is null)
            {
                var richOffer = offerForAssembly?.Invoke(assemblyId);
                var candidateOffer = richOffer?.OfferPrice ?? offerPriceForAssembly?.Invoke(assemblyId);
                if (candidateOffer is decimal displayOffer && displayOffer > 0m && displayOffer < assembly.SalePrice)
                {
                    candidateOffers[displayItem] = richOffer is not null
                        ? richOffer with { OfferPrice = decimal.Round(displayOffer, 2) }
                        : new AppliedOfferSnapshot(Guid.Empty, string.Empty, string.Empty, decimal.Round(displayOffer, 2));
                }
            }
            return [displayItem];
        }
        if (assembly.Units.Count == 0) throw new RetailException(409, "The selected build is no longer available.");
        if (line.Parts is not { Count: > 0 } parts)
        {
            physicalAssemblyCount[assemblyId] = physicalAssemblyCount.GetValueOrDefault(assemblyId) + 1;
            AssemblyRules.EnsureNoPlannedParts(assembly);
            var manualPrice = store ? line.SalePrice : null;
            var buildItem = Line(assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name, assembly.Code, photo, 1, assembly.SalePrice,
                manualPrice, null, assemblyId, null);
            if (manualPrice is null)
            {
                var richOffer = offerForAssembly?.Invoke(assemblyId);
                var candidateOffer = richOffer?.OfferPrice ?? offerPriceForAssembly?.Invoke(assemblyId);
                if (candidateOffer is decimal buildOffer && buildOffer > 0m && buildOffer < assembly.SalePrice)
                {
                    candidateOffers[buildItem] = richOffer is not null
                        ? richOffer with { OfferPrice = decimal.Round(buildOffer, 2) }
                        : new AppliedOfferSnapshot(Guid.Empty, string.Empty, string.Empty, decimal.Round(buildOffer, 2));
                }
            }
            return [buildItem];
        }
        if (!store) throw new RetailException(400, "Parts of a build are sold one by one at the store only.");
        if (assembly.SellMode != AssemblySellMode.FullOrSplit) throw new RetailException(409, "This build is sold as a whole only.");
        return parts.Select(part =>
        {
            var link = assembly.Units.SingleOrDefault(entry => entry.UnitId == part.UnitId)
                ?? throw new RetailException(400, "A selected part is not in this build.");
            var item = link.Unit.StockItem;
            return Line(link.Unit.Name, item.Code, item.Photos.FirstOrDefault()?.ThumbnailStorageKey ?? photo, 1, link.PartPrice,
                part.SalePrice, item.Id, assemblyId, link.UnitId);
        }).ToList();
    }

    /// <summary>A sale price above the shown price replaces it; below it, the difference is the line discount.</summary>
    private static OrderItem Line(string name, string code, string? thumbnail, int quantity, decimal shownPrice, decimal? salePrice,
        Guid? stockItemId, Guid? assemblyId, Guid? unitId)
    {
        if (salePrice is < 0 || (salePrice is decimal price && decimal.Round(price, 2) != price))
            throw new RetailException(400, "A sale price must be zero or more with at most 2 decimals.");
        var unitPrice = Math.Max(shownPrice, salePrice ?? shownPrice);
        var lineTotal = decimal.Round(unitPrice * quantity, 2);
        var discountAmount = salePrice is decimal sale ? decimal.Round((unitPrice - sale) * quantity, 2) : 0m;
        return new OrderItem
        {
            Id = Guid.CreateVersion7(), Name = name, Code = code, ThumbnailStorageKeySnapshot = thumbnail, Quantity = quantity,
            StockItemId = stockItemId, AssemblyId = assemblyId, UnitId = unitId, UnitPrice = unitPrice, LineTotal = lineTotal,
            DiscountAmount = discountAmount,
            OriginalUnitPrice = decimal.Round(shownPrice, 2)
        };
    }

    private static bool IsOfferEligibleForUnits(OrderItem item, LineUnitPlan plan, AppliedOfferSnapshot candidate)
    {
        if (candidate.OfferPrice <= 0m || candidate.OfferPrice >= item.UnitPrice) return false;
        if (plan.Units.Count == 0) return false;
        if (plan.EqualUnits)
        {
            if (plan.Units.Count != item.Quantity) return false;
            foreach (var unit in plan.Units)
            {
                if (candidate.OfferPrice >= unit.AcquisitionCost) continue;
                var unitApproved = IsUnitBelowCostApproved(candidate, unit.Id, unit.AcquisitionCost);
                if (!unitApproved) return false;
            }
            return true;
        }

        // Whole assembly (Reserved or DisplayOnly): total and component cost protection unless all units are in approved scope.
        var totalCost = decimal.Round(plan.Units.Sum(u => u.AcquisitionCost), 2);
        if (candidate.OfferPrice >= totalCost)
        {
            if (plan.Percents.Count == plan.Units.Count)
            {
                var allocated = AllocationMath.AllocateAmount(candidate.OfferPrice, plan.Percents);
                var allComponentsCovered = true;
                for (var k = 0; k < plan.Units.Count; k++)
                {
                    if (allocated[k] < plan.Units[k].AcquisitionCost) { allComponentsCovered = false; break; }
                }
                if (allComponentsCovered) return true;
            }
            else
            {
                return true;
            }
        }
        return candidate.AllowBelowCost
            && candidate.ApprovedUnitIds is not null
            && plan.Units.All(u => IsUnitBelowCostApproved(candidate, u.Id, u.AcquisitionCost));
    }

    internal static bool IsUnitBelowCostApproved(AppliedOfferSnapshot? offer, Guid unitId, decimal liveCost) =>
        offer is { AllowBelowCost: true, ApprovedUnitIds: not null }
        && offer.ApprovedUnitIds.Contains(unitId)
        && (offer.ApprovedUnitMaxCosts is null
            || (offer.ApprovedUnitMaxCosts.TryGetValue(unitId, out var maxCost) && liveCost <= maxCost));

    private static void ApplyOfficialOffer(OrderItem item, AppliedOfferSnapshot offer, DateTimeOffset now)
    {
        var discountAmount = decimal.Round((item.UnitPrice - offer.OfferPrice) * item.Quantity, 2);
        if (discountAmount <= 0m) return;
        item.DiscountAmount = discountAmount;
        item.OfferUnitPrice = offer.OfferPrice;
        item.OfferDiscountAmount = discountAmount;
        item.OfferId = offer.OfferId != Guid.Empty ? offer.OfferId : null;
        item.OfferTitleArSnapshot = !string.IsNullOrWhiteSpace(offer.TitleAr) ? offer.TitleAr : null;
        item.OfferTitleEnSnapshot = !string.IsNullOrWhiteSpace(offer.TitleEn) ? offer.TitleEn : null;
        item.OfferAppliedAtUtc = now.ToUniversalTime();
    }

    /// <summary>
    /// Simulates the exact claim order of <see cref="OrderStockAllocator.ClaimAsync"/> (whole builds, then split parts, then stock lines,
    /// FIFO by <c>(ReceivedAtUtc, Id)</c>) without reserving or mutating stock.
    /// </summary>
    public static async Task<Dictionary<OrderItem, LineUnitPlan>> ResolveExpectedUnitsAsync(
        RetailDbContext db, IReadOnlyList<OrderItem> items, CancellationToken cancellationToken)
    {
        var resolved = new Dictionary<OrderItem, LineUnitPlan>(ReferenceEqualityComparer.Instance);
        var previewedUnitIds = new HashSet<Guid>();
        foreach (var item in items.Where(item => item.AssemblyId is not null && item.UnitId is null))
            resolved[item] = await UnitsOfAsync(db, item, previewedUnitIds, cancellationToken);
        foreach (var item in items.Where(item => item.AssemblyId is not null && item.UnitId is not null))
            resolved[item] = await UnitsOfAsync(db, item, previewedUnitIds, cancellationToken);
        foreach (var item in items.Where(item => item.AssemblyId is null))
            resolved[item] = await UnitsOfAsync(db, item, previewedUnitIds, cancellationToken);
        return resolved;
    }

    private static async Task<LineUnitPlan> UnitsOfAsync(RetailDbContext db, OrderItem item, HashSet<Guid> previewedUnitIds, CancellationToken cancellationToken)
    {
        if (item.UnitId is Guid unitId)
        {
            var rows = await db.Units.AsNoTracking().Where(unit => unit.Id == unitId)
                .Select(unit => new { unit.Id, unit.AcquisitionCost, unit.PartnerId, unit.PartnerPercentOverride, unit.SerialNumber })
                .ToListAsync(cancellationToken);
            var units = rows.Select(u => new LineUnitInfo(u.Id, u.AcquisitionCost, u.PartnerId, u.PartnerPercentOverride, !string.IsNullOrWhiteSpace(u.SerialNumber))).ToList();
            foreach (var u in units) previewedUnitIds.Add(u.Id);
            return new LineUnitPlan(EqualUnits: true, units, units.Count == 1 ? [100m] : []);
        }
        if (item.AssemblyId is Guid assemblyId)
        {
            var assembly = await db.Assemblies.AsNoTracking().SingleOrDefaultAsync(a => a.Id == assemblyId, cancellationToken);
            if (assembly?.StockMode == AssemblyStockMode.DisplayOnly)
            {
                var stockIds = assembly.PlannedParts.Where(p => p.StockItemId is not null).Select(p => p.StockItemId!.Value).Distinct().ToList();
                var stockAlonePrices = stockIds.Count == 0
                    ? new Dictionary<Guid, decimal>()
                    : (await db.StockItems.AsNoTracking().Where(s => stockIds.Contains(s.Id))
                        .Select(s => new { s.Id, s.Price, s.AloneExtra })
                        .ToListAsync(cancellationToken))
                        .ToDictionary(s => s.Id, s => s.Price + (s.AloneExtra ?? 0m));

                var queuedByStock = new Dictionary<Guid, Queue<LineUnitInfo>>();
                foreach (var group in assembly.PlannedParts.Where(p => p.StockItemId is not null).GroupBy(p => p.StockItemId!.Value))
                {
                    var query = db.Units.AsNoTracking()
                        .Where(u => u.StockItemId == group.Key && u.Status == UnitStatus.Available);
                    if (previewedUnitIds.Count > 0)
                        query = query.Where(u => !previewedUnitIds.Contains(u.Id));
                    var rows = await query
                        .OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Take(group.Count())
                        .Select(u => new { u.Id, u.AcquisitionCost, u.PartnerId, u.PartnerPercentOverride, u.SerialNumber })
                        .ToListAsync(cancellationToken);
                    var units = rows.Select(u => new LineUnitInfo(u.Id, u.AcquisitionCost, u.PartnerId, u.PartnerPercentOverride, !string.IsNullOrWhiteSpace(u.SerialNumber))).ToList();
                    foreach (var u in units) previewedUnitIds.Add(u.Id);
                    queuedByStock[group.Key] = new Queue<LineUnitInfo>(units);
                }

                var orderedUnits = new List<LineUnitInfo>();
                var weights = new List<decimal>();
                foreach (var part in assembly.PlannedParts.Where(p => p.StockItemId is not null))
                {
                    var sid = part.StockItemId!.Value;
                    if (!queuedByStock.TryGetValue(sid, out var queue) || queue.Count == 0) continue;
                    orderedUnits.Add(queue.Dequeue());
                    weights.Add(part.Price is > 0 ? part.Price.Value : stockAlonePrices.GetValueOrDefault(sid));
                }
                return new LineUnitPlan(EqualUnits: false, orderedUnits, AllocationMath.DefaultAllocations(weights));
            }
            var buildRows = await db.AssemblyUnits.AsNoTracking()
                .Where(link => link.AssemblyId == assemblyId)
                .OrderBy(link => link.UnitId)
                .Select(link => new { link.Unit.Id, link.Unit.AcquisitionCost, link.Unit.PartnerId, link.Unit.PartnerPercentOverride, link.Unit.SerialNumber, link.AllocationPercent })
                .ToListAsync(cancellationToken);
            var buildUnits = buildRows.Select(u => new LineUnitInfo(u.Id, u.AcquisitionCost, u.PartnerId, u.PartnerPercentOverride, !string.IsNullOrWhiteSpace(u.SerialNumber))).ToList();
            var buildPercents = buildRows.Select(u => u.AllocationPercent).ToList();
            foreach (var u in buildUnits) previewedUnitIds.Add(u.Id);
            return new LineUnitPlan(EqualUnits: false, buildUnits, buildPercents);
        }
        var stockQuery = db.Units.AsNoTracking()
            .Where(unit => unit.StockItemId == item.StockItemId && unit.Status == UnitStatus.Available);
        if (previewedUnitIds.Count > 0)
            stockQuery = stockQuery.Where(unit => !previewedUnitIds.Contains(unit.Id));
        var stockRows = await stockQuery
            .OrderBy(unit => unit.ReceivedAtUtc).ThenBy(unit => unit.Id).Take(item.Quantity)
            .Select(unit => new { unit.Id, unit.AcquisitionCost, unit.PartnerId, unit.PartnerPercentOverride, unit.SerialNumber })
            .ToListAsync(cancellationToken);
        var stockUnits = stockRows.Select(u => new LineUnitInfo(u.Id, u.AcquisitionCost, u.PartnerId, u.PartnerPercentOverride, !string.IsNullOrWhiteSpace(u.SerialNumber))).ToList();
        foreach (var u in stockUnits) previewedUnitIds.Add(u.Id);
        return new LineUnitPlan(EqualUnits: true, stockUnits, AllocationMath.EqualPercentages(stockUnits.Count));
    }

    /// <summary>
    /// True when every individual piece in <paramref name="plan"/> stays at or above its protected floor
    /// (acquisition cost, or approved below-cost offer price for owner-approved units only) after <paramref name="candidateTotalDiscount"/>.
    /// </summary>
    public static bool AreAllUnitsAboveFloor(OrderItem item, LineUnitPlan plan, AppliedOfferSnapshot? appliedOffer, decimal candidateTotalDiscount)
    {
        if (plan.Units.Count == 0) return true;
        if (plan.EqualUnits)
        {
            var revenues = AllocationMath.AllocateEqual(item.LineTotal, plan.Units.Count);
            var discounts = AllocationMath.AllocateEqual(candidateTotalDiscount, plan.Units.Count);
            for (var k = 0; k < plan.Units.Count; k++)
            {
                var unit = plan.Units[k];
                var floor = IsUnitBelowCostApproved(appliedOffer, unit.Id, unit.AcquisitionCost)
                    && unit.AcquisitionCost > appliedOffer!.OfferPrice
                    ? appliedOffer.OfferPrice
                    : unit.AcquisitionCost;
                if (decimal.Round(revenues[k] - discounts[k], 2) < floor)
                    return false;
            }
            return true;
        }

        // Assembly: an approved below-cost assembly offer locks the line strictly at OfferPrice (zero further discount).
        var totalCost = decimal.Round(plan.Units.Sum(u => u.AcquisitionCost), 2);
        var netLine = decimal.Round(item.LineTotal - candidateTotalDiscount, 2);
        if (appliedOffer is { AllowBelowCost: true, ApprovedUnitIds: not null }
            && plan.Units.All(u => IsUnitBelowCostApproved(appliedOffer, u.Id, u.AcquisitionCost)))
        {
            if (appliedOffer.OfferPrice < totalCost)
                return netLine >= appliedOffer.OfferPrice;
            if (plan.Percents.Count == plan.Units.Count)
            {
                var offerAlloc = AllocationMath.AllocateAmount(appliedOffer.OfferPrice, plan.Percents);
                var anyComponentBelowCostAtOffer = false;
                for (var k = 0; k < plan.Units.Count; k++)
                    if (offerAlloc[k] < plan.Units[k].AcquisitionCost) { anyComponentBelowCostAtOffer = true; break; }
                if (anyComponentBelowCostAtOffer)
                    return netLine >= appliedOffer.OfferPrice;
            }
        }

        if (netLine < totalCost) return false;
        if (plan.Percents.Count == plan.Units.Count)
        {
            var revenues = AllocationMath.AllocateAmount(item.LineTotal, plan.Percents);
            var discounts = AllocationMath.AllocateAmount(candidateTotalDiscount, plan.Percents);
            for (var k = 0; k < plan.Units.Count; k++)
            {
                if (decimal.Round(revenues[k] - discounts[k], 2) < plan.Units[k].AcquisitionCost)
                    return false;
            }
        }
        return true;
    }

    /// <summary>
    /// Exact maximum additional discount (in EGP, 0.01 precision) that can be added to <paramref name="item"/> without
    /// pushing any individual piece below its protected cost/approved-offer floor.
    /// </summary>
    public static decimal MaxSafeAdditionalDiscount(OrderItem item, LineUnitPlan plan, AppliedOfferSnapshot? appliedOffer)
    {
        var remaining = Math.Max(0m, decimal.Round(item.LineTotal - item.DiscountAmount, 2));
        if (remaining <= 0m) return 0m;
        if (plan.Units.Count == 0) return remaining;
        if (!AreAllUnitsAboveFloor(item, plan, appliedOffer, item.DiscountAmount)) return 0m;
        var high = (long)decimal.Round(remaining * 100m, 0, MidpointRounding.AwayFromZero);
        long low = 0;
        while (low < high)
        {
            var mid = low + ((high - low + 1) / 2);
            var candidateDiscount = decimal.Round(item.DiscountAmount + mid / 100m, 2);
            if (AreAllUnitsAboveFloor(item, plan, appliedOffer, candidateDiscount))
                low = mid;
            else
                high = mid - 1;
        }
        return low / 100m;
    }

    /// <summary>
    /// Verifies that every line's expected units stay at or above their protected floor; throws 403 without revealing cost.
    /// </summary>
    public static void EnsureAllLinesAboveFloor(IReadOnlyList<OrderItem> items, Dictionary<OrderItem, LineUnitPlan> unitPlans,
        Dictionary<OrderItem, AppliedOfferSnapshot> appliedOffers)
    {
        foreach (var item in items)
        {
            if (!unitPlans.TryGetValue(item, out var plan)) continue;
            appliedOffers.TryGetValue(item, out var offer);
            if (!AreAllUnitsAboveFloor(item, plan, offer, item.DiscountAmount))
                throw new RetailException(403, BelowMinimumPriceMessage);
        }
    }

    /// <summary>
    /// Post-claim guard inside a POS confirm transaction: verifies the ACTUAL claimed units (after FOR UPDATE SKIP LOCKED)
    /// stayed at or above their protected floor, preventing concurrent FIFO shift from leaking a unit below cost.
    /// </summary>
    public static void EnsureClaimedComponentsAboveFloor(StoreOrder order, Dictionary<OrderItem, AppliedOfferSnapshot> appliedOffers)
    {
        foreach (var item in order.Items)
        {
            if (item.Components.Count == 0) continue;
            appliedOffers.TryGetValue(item, out var offer);
            var isAssembly = item.AssemblyId is not null && item.UnitId is null;
            if (isAssembly && offer is { AllowBelowCost: true, ApprovedUnitIds: not null }
                && item.Components.All(c => IsUnitBelowCostApproved(offer, c.UnitId, c.CostAmount)))
            {
                var netLine = decimal.Round(item.LineTotal - item.DiscountAmount, 2);
                if (netLine < offer.OfferPrice)
                    throw new RetailException(403, BelowMinimumPriceMessage);
                continue;
            }

            foreach (var component in item.Components)
            {
                var floor = !isAssembly
                    && IsUnitBelowCostApproved(offer, component.UnitId, component.CostAmount)
                    && component.CostAmount > offer!.OfferPrice
                    ? offer.OfferPrice
                    : component.CostAmount;
                if (decimal.Round(component.RevenueAmount - component.DiscountAmount, 2) < floor)
                    throw new RetailException(403, BelowMinimumPriceMessage);
            }
        }
    }

    /// <summary>
    /// Plans a proportional distribution of <paramref name="discount"/> over <paramref name="items"/> such that
    /// every line's share stays within <paramref name="maxPerLine"/> (0.01 exact), redistributing any capped overflow
    /// to other lines that still have safe headroom. Returns null if total headroom is insufficient.
    /// </summary>
    public static decimal[]? PlanCappedOrderDiscount(IReadOnlyList<OrderItem> items, decimal discount, IReadOnlyList<decimal> maxPerLine)
    {
        var shares = new decimal[items.Count];
        if (discount == 0m) return shares;
        if (discount < 0m || decimal.Round(discount, 2) != discount)
            throw new RetailException(400, "The discount must be zero or more.");
        var caps = new decimal[items.Count];
        var weights = new decimal[items.Count];
        var totalCap = 0m;
        for (var i = 0; i < items.Count; i++)
        {
            var left = Math.Max(0m, decimal.Round(items[i].LineTotal - items[i].DiscountAmount, 2));
            caps[i] = Math.Max(0m, Math.Min(left, decimal.Round(maxPerLine[i], 2)));
            weights[i] = left;
            totalCap = decimal.Round(totalCap + caps[i], 2);
        }
        if (discount > totalCap) return null;

        var remaining = discount;
        var unlocked = Enumerable.Range(0, items.Count).Where(i => caps[i] > 0m).ToList();
        while (remaining > 0m && unlocked.Count > 0)
        {
            var weightSum = unlocked.Sum(i => weights[i] > 0m ? weights[i] : caps[i] - shares[i]);
            if (weightSum <= 0m) break;
            var hitCap = false;
            var roundAssigned = 0m;
            var tentative = new decimal[unlocked.Count];
            for (var k = 0; k < unlocked.Count; k++)
            {
                var idx = unlocked[k];
                var room = decimal.Round(caps[idx] - shares[idx], 2);
                var w = weights[idx] > 0m ? weights[idx] : room;
                var delta = k == unlocked.Count - 1
                    ? decimal.Round(remaining - roundAssigned, 2)
                    : decimal.Round(remaining * w / weightSum, 2);
                if (delta < 0m) delta = 0m;
                if (delta > room)
                {
                    tentative[k] = room;
                    hitCap = true;
                }
                else
                {
                    tentative[k] = delta;
                }
                roundAssigned = decimal.Round(roundAssigned + tentative[k], 2);
            }

            for (var k = 0; k < unlocked.Count; k++)
                shares[unlocked[k]] = decimal.Round(shares[unlocked[k]] + tentative[k], 2);
            remaining = decimal.Round(discount - shares.Sum(), 2);
            unlocked = unlocked.Where(i => caps[i] - shares[i] > 0m).ToList();
            if (!hitCap && remaining != 0m) break;
        }

        // Settle any +/- 0.01 rounding residual within caps.
        var residual = decimal.Round(discount - shares.Sum(), 2);
        if (residual > 0m)
        {
            for (var i = items.Count - 1; i >= 0 && residual > 0m; i--)
            {
                var room = decimal.Round(caps[i] - shares[i], 2);
                if (room <= 0m) continue;
                var take = Math.Min(room, residual);
                shares[i] = decimal.Round(shares[i] + take, 2);
                residual = decimal.Round(residual - take, 2);
            }
        }
        else if (residual < 0m)
        {
            var deficit = decimal.Round(-residual, 2);
            for (var i = items.Count - 1; i >= 0 && deficit > 0m; i--)
            {
                if (shares[i] <= 0m) continue;
                var giveBack = Math.Min(shares[i], deficit);
                shares[i] = decimal.Round(shares[i] - giveBack, 2);
                deficit = decimal.Round(deficit - giveBack, 2);
            }
        }

        return decimal.Round(shares.Sum(), 2) == discount ? shares : null;
    }

    /// <summary>
    /// Spreads an order-level discount over the lines in proportion to what is left on each, allocating only to lines with
    /// positive remaining value so no line can ever end with a negative net amount (P05-BUG-07).
    /// </summary>
    public static void ApplyOrderDiscount(IReadOnlyList<OrderItem> items, decimal discount)
    {
        if (discount == 0) return;
        if (discount < 0 || decimal.Round(discount, 2) != discount) throw new RetailException(400, "The discount must be zero or more.");
        var left = items.Select(item => Math.Max(0m, decimal.Round(item.LineTotal - item.DiscountAmount, 2))).ToList();
        var total = left.Sum();
        if (discount > total) throw new RetailException(400, "The discount is larger than the order.");
        var shares = PlanCappedOrderDiscount(items, discount, left)
            ?? throw new RetailException(400, "The discount is larger than the order.");
        for (var index = 0; index < items.Count; index++)
            items[index].DiscountAmount = decimal.Round(items[index].DiscountAmount + shares[index], 2);
    }

    internal static string NewReference(DateTimeOffset now) =>
        $"MAS-{now:yyyyMMdd}-{RandomNumberGenerator.GetInt32(100000, 1000000)}";

    // Both entry points use the same unique index and must take the same transaction lock.
    internal static Task LockCreationKeyAsync(RetailDbContext db, string key, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({"order-checkout:" + key}, 600601))",
            cancellationToken);

    /// <summary>Starts an order with its customer, lines and totals; the caller sets channel-specific fields.</summary>
    public static StoreOrder NewOrder(OrderCustomer? customer, string fulfillment, OrderAddress? address, string channel,
        List<OrderItem> items, ShippingRate shipping, DateTimeOffset now)
    {
        var order = new StoreOrder
        {
            Id = Guid.CreateVersion7(),
            Reference = NewReference(now),
            TrackingToken = OrderRules.NewTrackingToken(),
            Channel = channel,
            CustomerName = OrderRules.Required(customer?.Name, 200, "Customer name"),
            PhoneNumber = OrderRules.Phone(customer?.Phone),
            PhoneHasWhatsApp = customer?.PhoneHasWhatsApp == true,
            WhatsAppNumber = OrderRules.WhatsAppNumber(customer),
            CustomerEmail = OrderRules.Email(customer?.Email),
            Governorate = address?.Governorate, Area = address?.Area, Street = address?.Street,
            Building = address?.Building, Landmark = address?.Landmark,
            FulfillmentMethod = fulfillment,
            Status = OrderStatus.New,
            PaymentStatus = PaymentStatus.Unpaid,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        foreach (var item in items) order.Items.Add(item);
        order.Subtotal = items.Sum(item => item.LineTotal - item.DiscountAmount);
        var delivery = fulfillment == OrderFulfillment.Delivery;
        order.DeliveryFee = delivery ? shipping.Fee : 0m;
        order.DeliveryTime = delivery ? OrderRules.Optional(shipping.DeliveryTime, 60, "Delivery time") : null;
        order.Total = order.Subtotal + order.DeliveryFee;
        return order;
    }
}
