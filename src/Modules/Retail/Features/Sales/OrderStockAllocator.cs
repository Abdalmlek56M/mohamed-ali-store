using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Stock claim/release used by the order status workflow (runs inside the caller's transaction).</summary>
internal static class OrderStockAllocator
{
    /// <summary>
    /// Claims stock for every line at confirmation: locks all referenced assemblies and stock items in deterministic
    /// global order (<c>assemblies ORDER BY id</c> → <c>stock_items ORDER BY id</c> → <c>inventory_units</c>) to eliminate
    /// AB/BA deadlocks and cross-transaction SKIP LOCKED livelocks. Claimed units become Sold with per-unit components.
    /// </summary>
    public static async Task ClaimAsync(RetailDbContext db, StoreOrder order, CancellationToken cancellationToken)
    {
        var assemblyIds = order.Items
            .Where(item => item.AssemblyId is not null)
            .Select(item => item.AssemblyId!.Value)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        if (assemblyIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM assemblies WHERE id = ANY({assemblyIds}) ORDER BY id FOR UPDATE",
                cancellationToken);

        var lockedAssemblies = assemblyIds.Length == 0
            ? new Dictionary<Guid, Assembly>()
            : await db.Assemblies.WithUnits()
                .Where(a => assemblyIds.Contains(a.Id))
                .ToDictionaryAsync(a => a.Id, cancellationToken);

        var stockItemIds = new SortedSet<Guid>();
        foreach (var item in order.Items)
        {
            if (item.AssemblyId is null && item.StockItemId is Guid directStockId)
                stockItemIds.Add(directStockId);
        }
        foreach (var assembly in lockedAssemblies.Values)
        {
            if (assembly.StockMode == AssemblyStockMode.DisplayOnly)
            {
                foreach (var part in assembly.PlannedParts)
                    if (part.StockItemId is Guid plannedStockId) stockItemIds.Add(plannedStockId);
            }
            else if (assembly.Copies > 1)
            {
                foreach (var link in assembly.Units)
                    stockItemIds.Add(link.Unit.StockItemId);
            }
        }
        if (stockItemIds.Count > 0)
        {
            var orderedStockIds = stockItemIds.ToArray();
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM stock_items WHERE id = ANY({orderedStockIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        }

        var claimedUnitIds = new HashSet<Guid>();
        foreach (var item in order.Items.Where(item => item.AssemblyId is not null && item.UnitId is null))
            await ClaimBuildAsync(db, lockedAssemblies, item, claimedUnitIds, cancellationToken);
        foreach (var group in order.Items.Where(item => item.AssemblyId is not null && item.UnitId is not null).GroupBy(item => item.AssemblyId!.Value))
            ClaimSplitParts(db, lockedAssemblies, group.Key, group.ToList(), claimedUnitIds);
        foreach (var item in order.Items.Where(item => item.AssemblyId is null))
            await ClaimStockLineAsync(db, item, claimedUnitIds, cancellationToken);
    }

    private static Assembly ValidateLockedBuild(Dictionary<Guid, Assembly> lockedAssemblies, Guid assemblyId)
    {
        if (!lockedAssemblies.TryGetValue(assemblyId, out var assembly)
            || assembly.Status is not (AssemblyStatus.Published or AssemblyStatus.Draft))
            throw new RetailException(409, "The selected build is no longer available.");
        if (assembly.Units.Any(link => link.Unit.Status is not (UnitStatus.InAssembly or UnitStatus.Available)))
            throw new RetailException(409, "One or more build components are no longer available.");
        return assembly;
    }

    private static async Task ClaimBuildAsync(RetailDbContext db, Dictionary<Guid, Assembly> lockedAssemblies, OrderItem item, HashSet<Guid> claimedUnitIds, CancellationToken cancellationToken)
    {
        var assembly = ValidateLockedBuild(lockedAssemblies, item.AssemblyId!.Value);
        if (assembly.StockMode == AssemblyStockMode.DisplayOnly)
        {
            await ClaimDisplayOnlyBuildAsync(db, assembly, item, claimedUnitIds, cancellationToken);
            return;
        }
        if (assembly.Units.Count == 0 || !AllocationMath.SumsToHundred(assembly.Units.Select(link => link.AllocationPercent)))
            throw new RetailException(409, "The build allocation is incomplete.");
        var links = assembly.Units.OrderBy(link => link.UnitId).ToList();
        var percents = links.Select(link => link.AllocationPercent).ToList();
        var units = links.Select(link => link.Unit).ToList();
        if (units.Any(u => !claimedUnitIds.Add(u.Id)))
            throw new RetailException(409, "One or more build components are already claimed in this order.");
        AddComponents(item, units, percents,
            links.Select(link => AssemblyRules.EffectiveWarranty(link, assembly, link.Unit.StockItem)).ToList());
        if (assembly.Copies > 1) await RefillCopyAsync(db, assembly, links, claimedUnitIds, cancellationToken);
        else assembly.Status = AssemblyStatus.Sold;
        assembly.RowVersion++;
    }

    /// <summary>
    /// Claims oldest available stock units for a DisplayOnly build without locking the assembly itself.
    /// Units keep AssemblyId = null so cancellations return them directly to Available stock.
    /// </summary>
    private static async Task ClaimDisplayOnlyBuildAsync(RetailDbContext db, Assembly assembly, OrderItem item, HashSet<Guid> claimedUnitIds, CancellationToken cancellationToken)
    {
        if (assembly.PlannedParts.Count == 0 || assembly.PlannedParts.Any(p => p.StockItemId is null))
            throw new RetailException(409, "The display-only build parts are not linked to stock.");
        var claimedByStock = new Dictionary<Guid, Queue<InventoryUnit>>();
        foreach (var group in assembly.PlannedParts.GroupBy(p => p.StockItemId!.Value))
        {
            var needed = group.Count();
            var excluded = claimedUnitIds.ToArray();
            var lockedIds = await db.Database.SqlQuery<Guid>(
                    $"SELECT id AS \"Value\" FROM inventory_units WHERE stock_item_id = {group.Key} AND status = 'Available' AND NOT (id = ANY({excluded})) ORDER BY received_at_utc, id LIMIT {needed} FOR UPDATE SKIP LOCKED")
                .ToListAsync(cancellationToken);
            var available = lockedIds.Count == needed
                ? await db.Units.Include(u => u.StockItem).Where(u => lockedIds.Contains(u.Id) && u.Status == UnitStatus.Available).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).ToListAsync(cancellationToken)
                : [];
            available = available.Where(u => u.Status == UnitStatus.Available && !claimedUnitIds.Contains(u.Id)).ToList();
            if (available.Count != needed)
                throw new RetailException(409, "Not enough available stock for one or more parts in this build.");
            foreach (var u in available) claimedUnitIds.Add(u.Id);
            claimedByStock[group.Key] = new Queue<InventoryUnit>(available);
        }
        var pairs = assembly.PlannedParts.Select(part => (Part: part, Unit: claimedByStock[part.StockItemId!.Value].Dequeue())).ToList();
        var weights = pairs.Select(pair => pair.Part.Price is > 0 ? pair.Part.Price.Value : AssemblyEditing.AlonePrice(pair.Unit.StockItem)).ToList();
        var percents = AllocationMath.DefaultAllocations(weights);
        var warranties = pairs.Select(pair =>
            assembly.WarrantyLabel is not null
                ? (assembly.WarrantyLabel, assembly.WarrantyMonths)
                : (pair.Unit.StockItem.WarrantyLabel, pair.Unit.StockItem.WarrantyMonths)).ToList();
        AddComponents(item, pairs.Select(p => p.Unit).ToList(), percents, warranties);
    }

    /// <summary>
    /// One copy of a multi-copy build was sold (owner decision, 13 Nov 2026): the sold parts leave the build and each is
    /// replaced by an available unit of the same MA item, keeping its price, warranty and share. A part with no
    /// replacement stays out and the build goes back to Draft for the owner to complete.
    /// </summary>
    private static async Task RefillCopyAsync(RetailDbContext db, Assembly assembly, List<AssemblyUnit> soldLinks, HashSet<Guid> claimedUnitIds, CancellationToken cancellationToken)
    {
        var missing = false;
        foreach (var sold in soldLinks)
        {
            assembly.Units.Remove(sold);
            db.AssemblyUnits.Remove(sold);
            sold.Unit.AssemblyId = null;
            var excluded = claimedUnitIds.ToArray();
            var replacementId = await db.Database.SqlQuery<Guid>(
                $"SELECT id AS \"Value\" FROM inventory_units WHERE stock_item_id = {sold.Unit.StockItemId} AND status = 'Available' AND NOT (id = ANY({excluded})) ORDER BY received_at_utc, id LIMIT 1 FOR UPDATE SKIP LOCKED")
                .ToListAsync(cancellationToken);
            if (replacementId.Count == 0 || !claimedUnitIds.Add(replacementId[0])) { missing = true; continue; }
            var unit = await db.Units.Include(entry => entry.StockItem).SingleAsync(entry => entry.Id == replacementId[0], cancellationToken);
            var link = AssemblyEditing.Link(assembly, unit, sold.AllocationPercent);
            link.PartPrice = sold.PartPrice;
            link.WarrantyLabel = sold.WarrantyLabel;
            link.WarrantyMonths = sold.WarrantyMonths;
        }
        assembly.Copies--;
        if (!missing) return;
        AssemblyEditing.ResetAllocations(assembly);
        assembly.Status = AssemblyStatus.Draft;
    }

    /// <summary>Split sale: the chosen parts are sold at their line prices, the rest return to stock and the build closes.</summary>
    private static void ClaimSplitParts(RetailDbContext db, Dictionary<Guid, Assembly> lockedAssemblies, Guid assemblyId, List<OrderItem> items, HashSet<Guid> claimedUnitIds)
    {
        var assembly = ValidateLockedBuild(lockedAssemblies, assemblyId);
        if (assembly.SellMode != AssemblySellMode.FullOrSplit)
            throw new RetailException(409, "This build is sold as a whole only.");
        foreach (var item in items)
        {
            var link = assembly.Units.SingleOrDefault(entry => entry.UnitId == item.UnitId)
                ?? throw new RetailException(409, "A selected part is no longer in the build.");
            if (!claimedUnitIds.Add(link.Unit.Id))
                throw new RetailException(409, "A selected part is already claimed in this order.");
            AddComponents(item, [link.Unit], [100m], [AssemblyRules.EffectiveWarranty(link, assembly, link.Unit.StockItem)]);
        }
        foreach (var link in assembly.Units.ToList())
        {
            if (link.Unit.Status != UnitStatus.Sold) { link.Unit.Status = UnitStatus.Available; link.Unit.RowVersion++; }
            link.Unit.AssemblyId = null;
            AssemblyEditing.Unlink(db, assembly, link);
        }
        assembly.Status = AssemblyStatus.Disassembled;
        assembly.RowVersion++;
    }

    /// <summary>Claims the oldest available units of a stock item (its lot).</summary>
    private static async Task ClaimStockLineAsync(RetailDbContext db, OrderItem item, HashSet<Guid> claimedUnitIds, CancellationToken cancellationToken)
    {
        if (item.StockItemId is not Guid stockItemId)
            throw new RetailException(409, "A stock line is missing its item reference.");
        var excluded = claimedUnitIds.ToArray();
        var lockedIds = await db.Database.SqlQuery<Guid>(
                $"SELECT id AS \"Value\" FROM inventory_units WHERE stock_item_id = {stockItemId} AND status = 'Available' AND NOT (id = ANY({excluded})) ORDER BY received_at_utc, id LIMIT {item.Quantity} FOR UPDATE SKIP LOCKED")
            .ToListAsync(cancellationToken);
        var available = lockedIds.Count == item.Quantity
            ? await db.Units.Include(unit => unit.StockItem).Where(unit => lockedIds.Contains(unit.Id) && unit.Status == UnitStatus.Available).OrderBy(unit => unit.ReceivedAtUtc).ThenBy(unit => unit.Id).ToListAsync(cancellationToken)
            : [];
        available = available.Where(u => u.Status == UnitStatus.Available && !claimedUnitIds.Contains(u.Id)).ToList();
        if (available.Count != item.Quantity)
            throw new RetailException(409, "Not enough available stock to confirm this order.");
        foreach (var u in available) claimedUnitIds.Add(u.Id);
        AddComponents(item, available, AllocationMath.EqualPercentages(available.Count),
            available.Select(unit => (unit.StockItem.WarrantyLabel, unit.StockItem.WarrantyMonths)).ToList(),
            equalUnits: true);
        item.UnitId = available[0].Id;
    }

    /// <summary>Records what each unit earned (revenue, discount, direct expense split by share) and its warranty as sold, and marks it Sold.</summary>
    private static void AddComponents(OrderItem item, IReadOnlyList<InventoryUnit> units, IReadOnlyList<decimal> percents,
        IReadOnlyList<(string? Label, int? Months)> warranties, bool equalUnits = false)
    {
        var revenues = equalUnits ? AllocationMath.AllocateEqual(item.LineTotal, units.Count) : AllocationMath.AllocateAmount(item.LineTotal, percents);
        var discounts = equalUnits ? AllocationMath.AllocateEqual(item.DiscountAmount, units.Count) : AllocationMath.AllocateAmount(item.DiscountAmount, percents);
        var expenses = equalUnits ? AllocationMath.AllocateEqual(item.DirectExpenseAmount, units.Count) : AllocationMath.AllocateAmount(item.DirectExpenseAmount, percents);
        for (var index = 0; index < units.Count; index++)
        {
            var unit = units[index];
            item.Components.Add(new OrderItemComponent
            {
                Id = Guid.CreateVersion7(), OrderItemId = item.Id, UnitId = unit.Id, AllocationPercent = percents[index],
                RevenueAmount = revenues[index], DiscountAmount = discounts[index], DirectExpenseAmount = expenses[index],
                CostAmount = unit.AcquisitionCost, WarrantyLabel = warranties[index].Label, WarrantyMonths = warranties[index].Months,
                NetProfit = AllocationMath.Net(revenues[index], discounts[index], expenses[index], unit.AcquisitionCost)
            });
            unit.Status = UnitStatus.Sold; unit.RowVersion++;
        }
        item.UnitCostSnapshot = decimal.Round(item.Components.Sum(component => component.CostAmount), 2);
        item.NetProfit = decimal.Round(item.Components.Sum(component => component.NetProfit), 2);
    }

    /// <summary>
    /// Returns claimed units on cancellation using the same deterministic lock order (<c>assemblies</c> → <c>stock_items</c> →
    /// <c>inventory_units</c>): parts still linked to their build go back into it (and the build is published again if all its
    /// parts are back in assembly); everything else goes back to stock. Never releases a unit currently held by another active order.
    /// </summary>
    public static async Task ReleaseAsync(RetailDbContext db, StoreOrder order, CancellationToken cancellationToken)
    {
        var unitIds = order.Items
            .SelectMany(item => item.Components)
            .Select(component => component.UnitId)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        if (unitIds.Length == 0) return;

        var unitMeta = await db.Units.AsNoTracking()
            .Where(u => unitIds.Contains(u.Id))
            .Select(u => new { u.Id, u.StockItemId, u.AssemblyId })
            .ToListAsync(cancellationToken);
        var assemblyIds = unitMeta
            .Where(u => u.AssemblyId is not null)
            .Select(u => u.AssemblyId!.Value)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        var stockItemIds = unitMeta
            .Select(u => u.StockItemId)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();

        if (assemblyIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM assemblies WHERE id = ANY({assemblyIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        if (stockItemIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM stock_items WHERE id = ANY({stockItemIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT id FROM inventory_units WHERE id = ANY({unitIds}) ORDER BY id FOR UPDATE",
            cancellationToken);

        var heldByOtherOrder = (await db.OrderItemComponents.AsNoTracking()
                .Where(c => unitIds.Contains(c.UnitId)
                    && c.OrderItem.OrderId != order.Id
                    && c.OrderItem.Order.Status != OrderStatus.Cancelled
                    && !db.OrderReturns.Any(r => r.OrderItemId == c.OrderItemId && r.UnitId == c.UnitId && r.Status != ReturnStatus.Rejected))
                .Select(c => c.UnitId)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();

        var releasableIds = unitIds.Where(id => !heldByOtherOrder.Contains(id)).ToArray();
        if (releasableIds.Length == 0) return;

        var units = await db.Units
            .Where(unit => unit.Status == UnitStatus.Sold && releasableIds.Contains(unit.Id))
            .OrderBy(unit => unit.Id)
            .ToListAsync(cancellationToken);
        foreach (var unit in units)
        {
            unit.Status = unit.AssemblyId is null ? UnitStatus.Available : UnitStatus.InAssembly;
            unit.RowVersion++;
        }
        var releasedBuildIds = units
            .Where(unit => unit.AssemblyId is not null)
            .Select(unit => unit.AssemblyId!.Value)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        if (releasedBuildIds.Length == 0) return;

        var builds = await db.Assemblies.WithUnits()
            .Where(a => releasedBuildIds.Contains(a.Id) && a.Status == AssemblyStatus.Sold)
            .OrderBy(a => a.Id)
            .ToListAsync(cancellationToken);
        foreach (var assembly in builds)
        {
            if (assembly.Units.Count > 0 && assembly.Units.All(link => link.Unit.Status == UnitStatus.InAssembly))
            {
                assembly.Status = AssemblyStatus.Published;
                assembly.RowVersion++;
            }
        }
    }

    /// <summary>
    /// Cancelling a <c>Shipped</c> order (already handed to the courier) MUST NOT return units directly to <c>Available</c>
    /// or re-publish assemblies before physical receipt is proven (P06-DEC-02). Moves claimed units into
    /// <see cref="UnitStatus.PendingInspection"/> and opens one <see cref="ReturnCategory.NotReceived"/> inspection return
    /// (zero monetary refund) per unit so stock returns only after staff inspects the returned item.
    /// </summary>
    public static async Task HoldShippedUnitsForReturnAsync(RetailDbContext db, StoreOrder order, Guid actorId,
        DateTimeOffset now, string? reason, CancellationToken cancellationToken)
    {
        var componentByUnit = order.Items
            .SelectMany(item => item.Components.Select(component => (Item: item, Component: component)))
            .GroupBy(entry => entry.Component.UnitId)
            .ToDictionary(group => group.Key, group => group.First());
        var unitIds = componentByUnit.Keys.OrderBy(id => id).ToArray();
        if (unitIds.Length == 0) return;

        var unitMeta = await db.Units.AsNoTracking()
            .Where(u => unitIds.Contains(u.Id))
            .Select(u => new { u.Id, u.StockItemId, u.AssemblyId })
            .ToListAsync(cancellationToken);
        var assemblyIds = unitMeta
            .Where(u => u.AssemblyId is not null)
            .Select(u => u.AssemblyId!.Value)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        var stockItemIds = unitMeta
            .Select(u => u.StockItemId)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();

        if (assemblyIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM assemblies WHERE id = ANY({assemblyIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        if (stockItemIds.Length > 0)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM stock_items WHERE id = ANY({stockItemIds}) ORDER BY id FOR UPDATE",
                cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT id FROM inventory_units WHERE id = ANY({unitIds}) ORDER BY id FOR UPDATE",
            cancellationToken);

        var heldByOtherOrder = (await db.OrderItemComponents.AsNoTracking()
                .Where(c => unitIds.Contains(c.UnitId)
                    && c.OrderItem.OrderId != order.Id
                    && c.OrderItem.Order.Status != OrderStatus.Cancelled
                    && !db.OrderReturns.Any(r => r.OrderItemId == c.OrderItemId && r.UnitId == c.UnitId && r.Status != ReturnStatus.Rejected))
                .Select(c => c.UnitId)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();

        var holdableIds = unitIds.Where(id => !heldByOtherOrder.Contains(id)).ToArray();
        if (holdableIds.Length == 0) return;

        var units = await db.Units.Include(unit => unit.StockItem)
            .Where(unit => unit.Status == UnitStatus.Sold && holdableIds.Contains(unit.Id))
            .OrderBy(unit => unit.Id)
            .ToListAsync(cancellationToken);
        if (units.Count == 0) return;

        var returnReason = string.IsNullOrWhiteSpace(reason)
            ? "Cancelled after shipping — awaiting physical return from courier."
            : reason;
        foreach (var unit in units)
        {
            unit.Status = UnitStatus.PendingInspection;
            unit.RowVersion++;
            var owner = componentByUnit[unit.Id];
            db.OrderReturns.Add(new OrderReturn
            {
                Id = Guid.CreateVersion7(),
                OrderId = order.Id,
                OrderItemId = owner.Item.Id,
                UnitId = unit.Id,
                RefundAmount = 0m,
                Reason = returnReason,
                Category = ReturnCategory.NotReceived,
                IsManual = false,
                ItemCode = unit.StockItem.Code,
                ItemName = unit.Name,
                CustomerName = order.CustomerName,
                CustomerPhone = order.PhoneNumber,
                Status = ReturnStatus.PendingInspection,
                CreatedByUserAccountId = actorId,
                CreatedAtUtc = now
            });
        }
        order.Events.Add(OrderMapping.Event("Return:PendingCourierReceipt",
            $"{units.Count} unit(s) awaiting courier return inspection", actorId, now));
    }
}
