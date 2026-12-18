using System.Security.Cryptography;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Prices order lines from stock items and builds and starts a new order; shared by checkout and POS.</summary>
internal static class OrderDrafting
{
    /// <summary>
    /// Online: only published items/builds at their shown price; the in-build price only for a builder build that qualifies
    /// (<see cref="OrderRules.EnsureBuildPrice"/>). Store: hidden items too, any price option, a free sale price per line
    /// (below the shown price it is recorded as the line discount) and split build sales.
    /// </summary>
    public static async Task<List<OrderItem>> PriceLinesAsync(RetailDbContext db, IReadOnlyList<OrderLineRequest>? lines, string channel,
        BuildPriceRule? buildPrice, CancellationToken cancellationToken, PriceOptionRule? priceOptions = null,
        Func<Guid, Guid?, decimal?>? offerPriceForStockItem = null, Func<Guid, decimal?>? offerPriceForAssembly = null,
        DateTimeOffset? now = null)
    {
        if (lines is null || lines.Count is < 1 or > OrderRules.MaxLines)
            throw new RetailException(400, $"An order needs between 1 and {OrderRules.MaxLines} lines.");
        var store = channel == OrderChannel.Store;
        var effectiveNow = now ?? DateTimeOffset.UtcNow;
        var items = new List<OrderItem>();
        var inBuildCategories = new List<Guid?>();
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
                items.AddRange(await PriceBuildAsync(db, assemblyId, line, store, effectiveNow, offerPriceForAssembly,
                    stockDemand, stockCap, physicalAssemblyCount, displayAssemblyDemand, cancellationToken));
            }
            else
            {
                items.Add(await PriceStockItemAsync(db, line.StockItemId!.Value, line, store, effectiveNow, inBuildCategories,
                    priceOptions, offerPriceForStockItem, stockDemand, stockCap, cancellationToken));
            }
        }
        if (!store && inBuildCategories.Count > 0) OrderRules.EnsureBuildPrice(inBuildCategories, buildPrice);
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
        return items;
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
        DateTimeOffset now, List<Guid?> inBuildCategories, PriceOptionRule? priceOptions, Func<Guid, Guid?, decimal?>? offerPriceForStockItem,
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
                Available = item.Units.Count(unit => unit.Status == UnitStatus.Available),
                MinCost = item.Units.Where(unit => unit.Status == UnitStatus.Available)
                    .Select(unit => (decimal?)unit.AcquisitionCost).Min()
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
        decimal? effectiveSalePrice = store ? line.SalePrice : null;
        if (!store && offerPriceForStockItem?.Invoke(stockItemId, row.Item.ProductId) is decimal offerPrice
            && OfferPriceFloor.EffectiveOfferPrice(offerPrice, row.MinCost, shown) is decimal safeOffer)
            effectiveSalePrice = safeOffer;
        return Line(row.Item.ModelName, row.Item.Code, row.Item.Photos.FirstOrDefault()?.ThumbnailStorageKey, line.Quantity, shown,
            effectiveSalePrice, stockItemId, null, null);
    }

    private static async Task<IEnumerable<OrderItem>> PriceBuildAsync(RetailDbContext db, Guid assemblyId, OrderLineRequest line, bool store,
        DateTimeOffset now, Func<Guid, decimal?>? offerPriceForAssembly, Dictionary<Guid, int> stockDemand,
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
                .Select(g => new { StockItemId = g.Key, Count = g.Count(), MinCost = g.Min(u => u.AcquisitionCost) })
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
            decimal? displaySale = store ? line.SalePrice : null;
            if (!store && offerPriceForAssembly?.Invoke(assemblyId) is decimal displayOffer)
            {
                var minBuildCost = assembly.PlannedParts.Sum(p => unitStats.TryGetValue(p.StockItemId!.Value, out var s) ? s.MinCost : 0m);
                if (OfferPriceFloor.EffectiveOfferPrice(displayOffer, minBuildCost > 0m ? minBuildCost : null, assembly.SalePrice) is decimal safeDisplayOffer)
                    displaySale = safeDisplayOffer;
            }
            return [Line(assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name, assembly.Code, photo, 1, assembly.SalePrice,
                displaySale, null, assemblyId, null)];
        }
        if (assembly.Units.Count == 0) throw new RetailException(409, "The selected build is no longer available.");
        if (line.Parts is not { Count: > 0 } parts)
        {
            physicalAssemblyCount[assemblyId] = physicalAssemblyCount.GetValueOrDefault(assemblyId) + 1;
            AssemblyRules.EnsureNoPlannedParts(assembly);
            decimal? buildSale = store ? line.SalePrice : null;
            if (!store && offerPriceForAssembly?.Invoke(assemblyId) is decimal buildOffer)
            {
                var buildCost = assembly.Units.Sum(link => link.Unit.AcquisitionCost);
                if (OfferPriceFloor.EffectiveOfferPrice(buildOffer, buildCost, assembly.SalePrice) is decimal safeBuildOffer)
                    buildSale = safeBuildOffer;
            }
            return [Line(assembly.PublicTitleAr ?? assembly.PublicTitleEn ?? assembly.Name, assembly.Code, photo, 1, assembly.SalePrice,
                buildSale, null, assemblyId, null)];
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
        return new OrderItem
        {
            Id = Guid.CreateVersion7(), Name = name, Code = code, ThumbnailStorageKeySnapshot = thumbnail, Quantity = quantity,
            StockItemId = stockItemId, AssemblyId = assemblyId, UnitId = unitId, UnitPrice = unitPrice, LineTotal = lineTotal,
            DiscountAmount = salePrice is decimal sale ? decimal.Round((unitPrice - sale) * quantity, 2) : 0m
        };
    }

    /// <summary>Spreads an order-level discount over the lines in proportion to what is left on each.</summary>
    public static void ApplyOrderDiscount(IReadOnlyList<OrderItem> items, decimal discount)
    {
        if (discount == 0) return;
        if (discount < 0 || decimal.Round(discount, 2) != discount) throw new RetailException(400, "The discount must be zero or more.");
        var left = items.Select(item => item.LineTotal - item.DiscountAmount).ToList();
        var total = left.Sum();
        if (discount > total) throw new RetailException(400, "The discount is larger than the order.");
        var shares = AllocationMath.AllocateAmount(discount, left.Select(value => total == 0 ? 0m : value / total * 100m).ToList());
        for (var index = 0; index < items.Count; index++) items[index].DiscountAmount += shares[index];
    }

    /// <summary>Starts an order with its customer, lines and totals; the caller sets channel-specific fields.</summary>
    public static StoreOrder NewOrder(OrderCustomer? customer, string fulfillment, OrderAddress? address, string channel,
        List<OrderItem> items, ShippingRate shipping, DateTimeOffset now)
    {
        var order = new StoreOrder
        {
            Id = Guid.CreateVersion7(),
            Reference = $"MAS-{now:yyyyMMdd}-{RandomNumberGenerator.GetInt32(100000, 1000000)}",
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
