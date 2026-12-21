using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Customer returns: open (from an order line or manually by code/serial and customer — unit goes to PendingInspection),
/// inspect (refund, unit back to stock or scrap, partner earnings reversed) or reject (unit stays sold).
/// </summary>
public sealed class ReturnService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    public async Task<IReadOnlyList<ReturnView>> ListReturnsAsync(string? status, string? category = null, bool includeContact = false, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.OrderReturns.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status)) { var value = status.Trim(); query = query.Where(item => item.Status == value); }
        if (!string.IsNullOrWhiteSpace(category)) { var cat = category.Trim(); query = query.Where(item => item.Category == cat); }
        var returns = await query.OrderByDescending(item => item.CreatedAtUtc).Take(300)
            .Select(item => new
            {
                Return = item,
                CanReject = item.Status == ReturnStatus.PendingInspection &&
                    (item.OrderId == null || db.Orders.Any(order => order.Id == item.OrderId && order.Status != OrderStatus.Cancelled))
            })
            .ToListAsync(cancellationToken);
        return returns.Select(item => MapReturn(item.Return, includeContact, item.CanReject)).ToList();
    }

    /// <summary>Finds sold units matching an item code, serial number, order reference, or customer phone/name for fast manual return creation.</summary>
    public async Task<IReadOnlyList<ReturnLookupCandidate>> LookupSoldUnitsAsync(string? query, bool includeContact = false, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        var q = query?.Trim();
        if (string.IsNullOrWhiteSpace(q)) return [];
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var pattern = LikePattern.Contains(q);
        var pendingReturns = db.PendingLinkedReturns();
        var matches = await (
            from component in db.OrderItemComponents.AsNoTracking()
            join item in db.OrderItems.AsNoTracking() on component.OrderItemId equals item.Id
            join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
            join unit in db.Units.AsNoTracking().Include(u => u.StockItem) on component.UnitId equals unit.Id
            where (order.Status == OrderStatus.Delivered || order.Status == OrderStatus.Completed)
                && ((includeSerials && EF.Functions.ILike(unit.SerialNumber ?? "", pattern, LikePattern.Escape))
                    || EF.Functions.ILike(unit.StockItem.Code, pattern, LikePattern.Escape)
                    || EF.Functions.ILike(unit.Name, pattern, LikePattern.Escape)
                    || EF.Functions.ILike(order.Reference, pattern, LikePattern.Escape)
                    || (includeContact && EF.Functions.ILike(order.PhoneNumber, pattern, LikePattern.Escape))
                    || EF.Functions.ILike(order.CustomerName, pattern, LikePattern.Escape))
            orderby order.CreatedAtUtc descending, component.Id descending
            select new
            {
                unit.Id,
                OrderId = order.Id,
                OrderItemId = item.Id,
                order.Reference,
                order.CustomerName,
                order.PhoneNumber,
                unit.Name,
                StockItemCode = unit.StockItem.Code,
                unit.SerialNumber,
                component.RevenueAmount,
                component.DiscountAmount,
                order.PaidAmount,
                order.RefundedAmount,
                ReservedRefund = pendingReturns.Where(entry => entry.OrderId == order.Id).Sum(entry => entry.RefundAmount)
            })
            .Take(15)
            .ToListAsync(cancellationToken);

        if (matches.Count == 0) return [];
        var orderItemIds = matches.Select(m => m.OrderItemId).Distinct().ToList();
        var returnedPairs = (await db.OrderReturns.AsNoTracking()
            .Where(r => r.OrderItemId != null && r.UnitId != null && orderItemIds.Contains(r.OrderItemId.Value) && r.Status != ReturnStatus.Rejected)
            .Select(r => new { OrderItemId = r.OrderItemId!.Value, UnitId = r.UnitId!.Value })
            .ToListAsync(cancellationToken))
            .Select(r => (r.OrderItemId, r.UnitId))
            .ToHashSet();

        return matches.Select(m => new ReturnLookupCandidate(
            m.Id, m.OrderId, m.OrderItemId, m.Reference, m.CustomerName,
            includeContact ? m.PhoneNumber : WarrantyRules.MaskPhone(m.PhoneNumber),
            m.Name, m.StockItemCode, includeSerials ? m.SerialNumber : null,
            ReturnRules.MaxRefund(m.RevenueAmount, m.DiscountAmount, m.PaidAmount, m.RefundedAmount, m.ReservedRefund),
            returnedPairs.Contains((m.OrderItemId, m.Id)))).ToList();
    }

    public async Task<ReturnView> CreateReturnAsync(ReturnCreateRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        var reason = RequireReason(request.Reason);
        var category = ValidateCategory(request.Category);
        var refund = ValidateRefund(request.RefundAmount);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.LockOrderAsync(request.OrderId, cancellationToken);
            var order = await db.Orders.Include(item => item.Items).ThenInclude(item => item.Components)
                .SingleOrDefaultAsync(item => item.Id == request.OrderId, cancellationToken)
                ?? throw new RetailException(404, "Order was not found.");
            if (order.Status is not (OrderStatus.Delivered or OrderStatus.Completed))
                throw new RetailException(409, "A return can only be opened for a delivered or completed order.");
            var item = order.Items.SingleOrDefault(entry => entry.Id == request.OrderItemId)
                ?? throw new RetailException(404, "Order line was not found.");
            var component = item.Components.SingleOrDefault(entry => entry.UnitId == request.UnitId)
                ?? throw new RetailException(404, "The selected unit is not part of this order line.");
            var entity = await OpenLinkedReturnAsync(db, order, item, component, refund, reason, category, actorId, null, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact, canReject: true);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Opens a manual return by item code/serial & customer (from Admin or Cashier). Links to the sold order/unit automatically when matched.</summary>
    public async Task<ReturnView> CreateManualReturnAsync(ManualReturnCreateRequest request, Guid actorId, bool allowStandalone = true, bool includeContact = false, CancellationToken cancellationToken = default)
    {
        var reason = RequireReason(request.Reason);
        var category = ValidateCategory(request.Category);
        var refund = ValidateRefund(request.RefundAmount);

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var codeOrSerial = OrderRules.Optional(request.ItemCodeOrSerial, 64, "Item code or serial");
            var resolvedUnitId = request.UnitId ?? await ResolveManualUnitAsync(db, codeOrSerial, cancellationToken);

            if (resolvedUnitId is Guid unitId)
            {
                var entity = await OpenManualLinkedReturnAsync(db, request, unitId, refund, reason, category, actorId, cancellationToken);
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return MapReturn(entity, includeContact, canReject: true);
            }

            if (!allowStandalone)
                throw new RetailException(403, "Only staff with return processing permission can create unlinked manual returns. Select a matching delivered unit first.");

            // Standalone manual return (not linked to a system order/unit)
            var itemName = OrderRules.Optional(request.ItemName, 255, "Item name");
            if (itemName is null && codeOrSerial is null)
                throw new RetailException(400, "Provide an item code, serial number, or item name.");
            var customerName = OrderRules.Optional(request.CustomerName, 200, "Customer name")
                ?? throw new RetailException(400, "Customer name is required for a manual return.");
            var customerPhone = OrderRules.Optional(request.CustomerPhone, 32, "Customer phone");
            var nowManual = timeProvider.GetUtcNow().ToUniversalTime();
            var manualEntity = new OrderReturn
            {
                Id = Guid.CreateVersion7(), OrderId = null, OrderItemId = null, UnitId = null,
                RefundAmount = refund, Reason = reason, Category = category, IsManual = true,
                ItemCode = codeOrSerial, ItemName = itemName ?? codeOrSerial,
                CustomerName = customerName, CustomerPhone = customerPhone,
                Status = ReturnStatus.PendingInspection, CreatedByUserAccountId = actorId, CreatedAtUtc = nowManual
            };
            db.OrderReturns.Add(manualEntity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(manualEntity, includeContact, canReject: true);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static async Task<Guid?> ResolveManualUnitAsync(RetailDbContext db, string? codeOrSerial, CancellationToken cancellationToken)
    {
        if (codeOrSerial is null) return null;
        var pattern = LikePattern.Escaped(codeOrSerial);
        var exactUnits = db.Units.Where(unit =>
            (unit.SerialNumber != null && EF.Functions.ILike(unit.SerialNumber, pattern, LikePattern.Escape)) ||
            EF.Functions.ILike(unit.StockItem.Code, pattern, LikePattern.Escape));
        var matches = await exactUnits
            .Where(unit => unit.Status == UnitStatus.Sold || unit.Status == UnitStatus.PendingInspection ||
                db.OrderReturns.Any(entry => entry.UnitId == unit.Id && entry.Status != ReturnStatus.Rejected))
            .Select(unit => unit.Id).Take(2).ToListAsync(cancellationToken);

        if (matches.Count > 1)
            throw new RetailException(409, "This code matches multiple units. Select the unit from the return lookup.");
        if (matches.Count == 1) return matches[0];
        if (await exactUnits.AnyAsync(cancellationToken))
            throw new RetailException(409, "This code has no matching unit from a delivered or completed order.");
        return null;
    }

    private async Task<OrderReturn> OpenManualLinkedReturnAsync(RetailDbContext db, ManualReturnCreateRequest request,
        Guid unitId, decimal refund, string reason, string? category, Guid actorId, CancellationToken cancellationToken)
    {
        var orderId = await db.OrderItemComponents.AsNoTracking()
            .Where(c => c.UnitId == unitId && (c.OrderItem.Order.Status == OrderStatus.Delivered || c.OrderItem.Order.Status == OrderStatus.Completed)
                && !db.OrderReturns.Any(r => r.OrderItemId == c.OrderItemId && r.UnitId == unitId && r.Status == ReturnStatus.Inspected))
            .OrderByDescending(c => c.Id)
            .Select(c => (Guid?)c.OrderItem.OrderId)
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new RetailException(409, "This unit has no active sale on a delivered or completed order.");

        await db.LockOrderAsync(orderId, cancellationToken);
        var order = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Components)
            .SingleOrDefaultAsync(o => o.Id == orderId, cancellationToken);
        if (order is null || order.Status is not (OrderStatus.Delivered or OrderStatus.Completed))
            throw new RetailException(409, "This unit has no active sale on a delivered or completed order.");
        var item = order.Items.SingleOrDefault(entry => entry.Components.Any(component => component.UnitId == unitId))
            ?? throw new RetailException(409, "The selected unit is no longer part of this order.");
        var component = item.Components.Single(entry => entry.UnitId == unitId);
        return await OpenLinkedReturnAsync(db, order, item, component, refund, reason, category, actorId, request, cancellationToken);
    }

    private async Task<OrderReturn> OpenLinkedReturnAsync(RetailDbContext db, StoreOrder order, OrderItem item,
        OrderItemComponent component, decimal refund, string reason, string? category, Guid actorId,
        ManualReturnCreateRequest? manual, CancellationToken cancellationToken)
    {
        await LockUnitAsync(db, component.UnitId, cancellationToken);
        if (await db.OrderReturns.AnyAsync(entry => entry.OrderItemId == item.Id && entry.UnitId == component.UnitId &&
            entry.Status != ReturnStatus.Rejected, cancellationToken))
            throw new RetailException(409, "This unit already has a return record.");
        var unit = await db.Units.Include(u => u.StockItem).SingleAsync(entry => entry.Id == component.UnitId, cancellationToken);
        if (unit.Status != UnitStatus.Sold)
            throw new RetailException(409, "Only a sold unit can be returned.");
        // Both opening paths hold the order lock while reserving from the collected amount.
        var reserved = await db.PendingLinkedReturns().Where(entry => entry.OrderId == order.Id)
            .SumAsync(entry => entry.RefundAmount, cancellationToken);
        var maxRefund = ReturnRules.MaxRefund(component.RevenueAmount, component.DiscountAmount,
            order.PaidAmount, order.RefundedAmount, reserved);
        if (refund > maxRefund)
            throw new RetailException(400, $"The refund must be between 0 and {maxRefund:0.##} (paid refundable amount).");

        var now = timeProvider.GetUtcNow().ToUniversalTime();
        unit.Status = UnitStatus.PendingInspection;
        unit.RowVersion++;
        var entity = new OrderReturn
        {
            Id = Guid.CreateVersion7(), OrderId = order.Id, OrderItemId = item.Id, UnitId = component.UnitId,
            RefundAmount = refund, Reason = reason, Category = category, IsManual = manual is not null,
            ItemCode = unit.StockItem.Code, ItemName = unit.Name,
            CustomerName = OrderRules.Optional(manual?.CustomerName, 200, "Customer name") ?? order.CustomerName,
            CustomerPhone = OrderRules.Optional(manual?.CustomerPhone, 32, "Customer phone") ?? order.PhoneNumber,
            Status = ReturnStatus.PendingInspection, CreatedByUserAccountId = actorId, CreatedAtUtc = now
        };
        db.OrderReturns.Add(entity);
        var eventNotes = manual is null ? $"{item.Name} · {reason}" : $"Manual · {item.Name} · {reason}";
        order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Opened", Notes = eventNotes, ActorUserAccountId = actorId, CreatedAtUtc = now });
        order.UpdatedAtUtc = now;
        order.RowVersion++;
        return entity;
    }

    /// <summary>Returns the immutable refund decision inputs for the HTTP inspection permission check.</summary>
    public async Task<bool> RequiresRefundDisbursementAsync(Guid id, long rowVersion, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var pending = await db.OrderReturns.AsNoTracking().SingleOrDefaultAsync(entry => entry.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Return was not found.");
        EnsureCanInspect(pending, rowVersion);
        return pending.RefundAmount > 0m;
    }

    public async Task<ReturnView> InspectReturnAsync(Guid id, ReturnInspectRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        var condition = request.Condition?.Trim();
        if (condition is not ("New" or "Used" or "Open Box" or "Scrap"))
            throw new RetailException(400, "Inspection condition must be New, Used, Open Box, or Scrap.");
        var notes = OrderRules.Optional(request.Notes, 500, "Inspection notes");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM order_returns WHERE id = {id} FOR UPDATE", cancellationToken);
            var entity = await db.OrderReturns.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Return was not found.");
            EnsureCanInspect(entity, request.RowVersion);
            var now = timeProvider.GetUtcNow().ToUniversalTime();

            entity.Status = ReturnStatus.Inspected; entity.InspectionCondition = condition; entity.InspectionNotes = notes;
            entity.InspectedByUserAccountId = actorId; entity.InspectedAtUtc = now; entity.RowVersion++;

            if (entity.OrderId is Guid orderId && entity.OrderItemId is Guid orderItemId && entity.UnitId is Guid unitId)
            {
                await db.LockOrderAsync(orderId, cancellationToken);
                var order = await db.Orders.WithDetails().SingleAsync(item => item.Id == orderId, cancellationToken);
                var item = order.Items.Single(entry => entry.Id == orderItemId);
                if (item.AssemblyId is Guid assemblyId)
                {
                    // Inventory allocation takes the assembly lock before the unit lock.
                    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM assemblies WHERE id = {assemblyId} FOR UPDATE", cancellationToken);
                    var assembly = await db.Assemblies.SingleOrDefaultAsync(entry => entry.Id == assemblyId, cancellationToken);
                    if (assembly is not null && assembly.Status == AssemblyStatus.Sold)
                    {
                        assembly.Status = AssemblyStatus.Disassembled;
                        assembly.UpdatedAtUtc = now; assembly.RowVersion++;
                    }
                }
                var unit = await GetPendingReturnUnitAsync(db, unitId, cancellationToken);
                unit.InspectionCondition = condition;
                unit.Status = ReturnRules.InspectedUnitStatus(unit.Condition, condition);
                unit.AssemblyId = null; unit.RowVersion++;
                var orderRefundable = ReturnRules.RemainingPaid(order.PaidAmount, order.RefundedAmount);
                if (entity.RefundAmount > orderRefundable)
                    throw new RetailException(409, $"Refund amount ({entity.RefundAmount:0.##}) exceeds remaining paid amount ({orderRefundable:0.##}).");
                order.RefundedAmount = decimal.Round(order.RefundedAmount + entity.RefundAmount, 2);
                if (order.PaidAmount > 0 && order.RefundedAmount >= order.PaidAmount) order.PaymentStatus = PaymentStatus.Refunded;
                order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Inspected", Notes = $"{condition} · refund {entity.RefundAmount}", ActorUserAccountId = actorId, CreatedAtUtc = now });
                order.UpdatedAtUtc = now; order.RowVersion++;

                if (order.Status != OrderStatus.Cancelled)
                {
                    await WarrantyRegistry.VoidForUnitAsync(db, order.Id, unit.Id, "Returned", actorId, now, cancellationToken);
                    await PartnerEarningsPosting.ReverseForReturnAsync(db, entity, item, unit.Id, condition, now, cancellationToken);
                    await CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync(db, entity.Id, order.Id, unit.Id, actorId, now, cancellationToken);
                }
                // Match payouts: lock the partner and commission beneficiary before the money account.
                // An unfunded refund still rolls back all reversals in this transaction.
                if (entity.RefundAmount > 0)
                    await MoneyLedger.PostOutAsync(db, request.RefundAccountId, MoneyAccountKind.Cash, new MoneyEntry(MoneySource.Refund, entity.Id,
                        entity.RefundAmount, order.Reference, null, BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
            }
            else if (entity.RefundAmount > 0)
            {
                var reference = entity.ItemCode ?? entity.CustomerName ?? "Manual return";
                await MoneyLedger.PostOutAsync(db, request.RefundAccountId, MoneyAccountKind.Cash, new MoneyEntry(MoneySource.Refund, entity.Id,
                    entity.RefundAmount, reference, entity.Reason, BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact, canReject: false);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<ReturnView> RejectReturnAsync(Guid id, ReturnRejectRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        var notes = OrderRules.Optional(request.Notes, 500, "Inspection notes");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM order_returns WHERE id = {id} FOR UPDATE", cancellationToken);
            var entity = await db.OrderReturns.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Return was not found.");
            if (entity.RowVersion != request.RowVersion) throw new RetailException(409, "The return was changed by another user.");
            if (entity.Status != ReturnStatus.PendingInspection) throw new RetailException(409, "Only a pending return can be rejected.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            StoreOrder? linkedOrder = null;
            if (entity.OrderId is Guid orderId)
            {
                await db.LockOrderAsync(orderId, cancellationToken);
                linkedOrder = await db.Orders.WithDetails().SingleAsync(item => item.Id == orderId, cancellationToken);
                if (linkedOrder.Status == OrderStatus.Cancelled)
                    throw new RetailException(409, "A return for a cancelled shipment cannot be rejected; inspect it to restock or scrap the unit.");
            }
            if (entity.UnitId is Guid unitId)
            {
                var unit = await GetPendingReturnUnitAsync(db, unitId, cancellationToken);
                unit.Status = UnitStatus.Sold; unit.RowVersion++;
            }
            entity.Status = ReturnStatus.Rejected; entity.InspectionNotes = notes;
            entity.InspectedByUserAccountId = actorId; entity.InspectedAtUtc = now; entity.RowVersion++;
            if (linkedOrder is not null)
            {
                linkedOrder.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Rejected", Notes = notes, ActorUserAccountId = actorId, CreatedAtUtc = now });
                linkedOrder.UpdatedAtUtc = now; linkedOrder.RowVersion++;
                if (linkedOrder.Status == OrderStatus.Completed)
                    await CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync(db, linkedOrder, actorId, now, cancellationToken, ignoredReturnId: entity.Id);
            }
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact, canReject: false);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static Task LockUnitAsync(RetailDbContext db, Guid id, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {id} FOR UPDATE", cancellationToken);

    private static async Task<InventoryUnit> GetPendingReturnUnitAsync(RetailDbContext db, Guid id, CancellationToken cancellationToken)
    {
        await LockUnitAsync(db, id, cancellationToken);
        var unit = await db.Units.SingleOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (unit is null || unit.Status != UnitStatus.PendingInspection)
            throw new RetailException(409, "The unit is no longer pending return inspection.");
        return unit;
    }

    private static void EnsureCanInspect(OrderReturn entity, long rowVersion)
    {
        if (entity.RowVersion != rowVersion) throw new RetailException(409, "The return was changed by another user.");
        if (entity.Status != ReturnStatus.PendingInspection) throw new RetailException(409, "Only a pending return can be inspected.");
    }

    private static string RequireReason(string? reason) => OrderRules.Optional(reason, 500, "Return reason")
        ?? throw new RetailException(400, "A return reason is required.");

    private static decimal ValidateRefund(decimal amount)
    {
        if (amount < 0m) throw new RetailException(400, "The refund cannot be negative.");
        var refund = decimal.Round(amount, 2);
        if (refund > 9_999_999_999_999_999.99m) throw new RetailException(400, "The refund exceeds the supported amount.");
        return refund;
    }

    internal static string? ValidateCategory(string? category)
    {
        if (string.IsNullOrWhiteSpace(category)) return null;
        var trimmed = category.Trim();
        return trimmed is ReturnCategory.Warranty or ReturnCategory.Damaged or ReturnCategory.NotReceived
            ? trimmed
            : throw new RetailException(400, "Return category must be Warranty, Damaged, or NotReceived.");
    }

    private static ReturnView MapReturn(OrderReturn entity, bool includeContact, bool canReject) => new(entity.Id, entity.OrderId, entity.OrderItemId,
        entity.UnitId, entity.RefundAmount, entity.Reason, entity.Status, entity.InspectionCondition,
        entity.InspectionNotes, entity.InspectedByUserAccountId, entity.InspectedAtUtc, entity.CreatedAtUtc, entity.RowVersion,
        canReject, entity.Category, entity.IsManual, entity.ItemCode, entity.ItemName, entity.CustomerName,
        includeContact ? entity.CustomerPhone : (entity.CustomerPhone is null ? null : WarrantyRules.MaskPhone(entity.CustomerPhone)));
}
