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
        return (await query.OrderByDescending(item => item.CreatedAtUtc).Take(300).ToListAsync(cancellationToken)).Select(item => MapReturn(item, includeContact)).ToList();
    }

    /// <summary>Finds sold units matching an item code, serial number, order reference, or customer phone/name for fast manual return creation.</summary>
    public async Task<IReadOnlyList<ReturnLookupCandidate>> LookupSoldUnitsAsync(string? query, bool includeContact = false, bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        var q = query?.Trim();
        if (string.IsNullOrWhiteSpace(q)) return [];
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var pattern = LikePattern.Contains(q);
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
            orderby order.CreatedAtUtc descending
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
                MaxRefund = component.RevenueAmount - component.DiscountAmount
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
            Math.Max(0, decimal.Round(m.MaxRefund, 2)),
            returnedPairs.Contains((m.OrderItemId, m.Id)))).ToList();
    }

    public async Task<ReturnView> CreateReturnAsync(ReturnCreateRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
            throw new RetailException(400, "A return reason is required.");
        var category = ValidateCategory(request.Category);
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
            if (await db.OrderReturns.AnyAsync(entry => entry.OrderItemId == item.Id && entry.UnitId == component.UnitId && entry.Status != ReturnStatus.Rejected, cancellationToken))
                throw new RetailException(409, "This unit already has a return record.");
            var componentNet = Math.Max(0m, component.RevenueAmount - component.DiscountAmount);
            var orderRefundable = Math.Max(0m, order.PaidAmount - order.RefundedAmount);
            var maxRefund = Math.Min(componentNet, orderRefundable);
            var refund = decimal.Round(request.RefundAmount, 2);
            if (refund < 0 || refund > maxRefund)
                throw new RetailException(400, $"The refund must be between 0 and {maxRefund:0.##} (paid refundable amount).");
            var unit = await db.Units.Include(u => u.StockItem).SingleAsync(entry => entry.Id == component.UnitId, cancellationToken);
            if (unit.Status == UnitStatus.PendingInspection || unit.Status == UnitStatus.Scrapped)
                throw new RetailException(409, "This unit cannot be returned again.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            unit.Status = UnitStatus.PendingInspection; unit.RowVersion++;
            var entity = new OrderReturn
            {
                Id = Guid.CreateVersion7(), OrderId = order.Id, OrderItemId = item.Id, UnitId = component.UnitId,
                RefundAmount = refund, Reason = request.Reason.Trim(), Category = category, IsManual = false,
                ItemCode = unit.StockItem.Code, ItemName = unit.Name,
                CustomerName = order.CustomerName, CustomerPhone = order.PhoneNumber,
                Status = ReturnStatus.PendingInspection, CreatedByUserAccountId = actorId, CreatedAtUtc = now
            };
            db.OrderReturns.Add(entity);
            order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Opened", Notes = $"{item.Name} · {request.Reason.Trim()}", ActorUserAccountId = actorId, CreatedAtUtc = now });
            order.UpdatedAtUtc = now; order.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Opens a manual return by item code/serial & customer (from Admin or Cashier). Links to the sold order/unit automatically when matched.</summary>
    public async Task<ReturnView> CreateManualReturnAsync(ManualReturnCreateRequest request, Guid actorId, bool allowStandalone = true, bool includeContact = false, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
            throw new RetailException(400, "A return reason is required.");
        var category = ValidateCategory(request.Category);
        var refund = decimal.Round(request.RefundAmount, 2);
        if (refund < 0)
            throw new RetailException(400, "The refund cannot be negative.");

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            Guid? resolvedUnitId = request.UnitId;
            var codeOrSerial = request.ItemCodeOrSerial?.Trim();
            if (resolvedUnitId is null && !string.IsNullOrWhiteSpace(codeOrSerial))
            {
                var exactUnits = await db.Units.Include(u => u.StockItem)
                    .Where(u => u.Status == UnitStatus.Sold && (u.SerialNumber == codeOrSerial || u.StockItem.Code == codeOrSerial))
                    .Take(2)
                    .ToListAsync(cancellationToken);
                if (exactUnits.Count == 1) resolvedUnitId = exactUnits[0].Id;
            }

            if (resolvedUnitId is Guid unitId)
            {
                var linkedComponent = await db.OrderItemComponents
                    .Include(c => c.OrderItem)
                    .Where(c => c.UnitId == unitId && (c.OrderItem.Order.Status == OrderStatus.Delivered || c.OrderItem.Order.Status == OrderStatus.Completed))
                    .OrderByDescending(c => c.OrderItem.OrderId)
                    .FirstOrDefaultAsync(cancellationToken);

                if (linkedComponent is not null)
                {
                    await db.LockOrderAsync(linkedComponent.OrderItem.OrderId, cancellationToken);
                    var order = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Components)
                        .SingleOrDefaultAsync(o => o.Id == linkedComponent.OrderItem.OrderId, cancellationToken);
                    if (order is not null && order.Status is (OrderStatus.Delivered or OrderStatus.Completed))
                    {
                        var item = order.Items.Single(entry => entry.Id == linkedComponent.OrderItemId);
                        if (await db.OrderReturns.AnyAsync(entry => entry.OrderItemId == item.Id && entry.UnitId == unitId && entry.Status != ReturnStatus.Rejected, cancellationToken))
                            throw new RetailException(409, "This unit already has a return record.");
                        var componentNet = Math.Max(0m, linkedComponent.RevenueAmount - linkedComponent.DiscountAmount);
                        var orderRefundable = Math.Max(0m, order.PaidAmount - order.RefundedAmount);
                        var maxRefund = Math.Min(componentNet, orderRefundable);
                        if (refund > maxRefund)
                            throw new RetailException(400, $"The refund must be between 0 and {maxRefund:0.##} (paid refundable amount).");
                        var unit = await db.Units.Include(u => u.StockItem).SingleAsync(entry => entry.Id == unitId, cancellationToken);
                        if (unit.Status == UnitStatus.PendingInspection || unit.Status == UnitStatus.Scrapped)
                            throw new RetailException(409, "This unit cannot be returned again.");
                        var now = timeProvider.GetUtcNow().ToUniversalTime();
                        unit.Status = UnitStatus.PendingInspection; unit.RowVersion++;
                        var entity = new OrderReturn
                        {
                            Id = Guid.CreateVersion7(), OrderId = order.Id, OrderItemId = item.Id, UnitId = unitId,
                            RefundAmount = refund, Reason = request.Reason.Trim(), Category = category, IsManual = true,
                            ItemCode = unit.StockItem.Code, ItemName = unit.Name,
                            CustomerName = OrderRules.Optional(request.CustomerName, 200, "Customer name") ?? order.CustomerName,
                            CustomerPhone = OrderRules.Optional(request.CustomerPhone, 32, "Customer phone") ?? order.PhoneNumber,
                            Status = ReturnStatus.PendingInspection, CreatedByUserAccountId = actorId, CreatedAtUtc = now
                        };
                        db.OrderReturns.Add(entity);
                        order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Opened", Notes = $"Manual · {item.Name} · {request.Reason.Trim()}", ActorUserAccountId = actorId, CreatedAtUtc = now });
                        order.UpdatedAtUtc = now; order.RowVersion++;
                        await db.SaveChangesAsync(cancellationToken);
                        await transaction.CommitAsync(cancellationToken);
                        return MapReturn(entity, includeContact);
                    }
                }
            }

            if (!allowStandalone)
                throw new RetailException(403, "Only staff with return processing permission can create unlinked manual returns. Select a matching delivered unit first.");

            // Standalone manual return (not linked to a system order/unit)
            var itemName = OrderRules.Optional(request.ItemName, 255, "Item name");
            var itemCode = OrderRules.Optional(codeOrSerial, 64, "Item code or serial");
            if (itemName is null && itemCode is null)
                throw new RetailException(400, "Provide an item code, serial number, or item name.");
            var customerName = OrderRules.Optional(request.CustomerName, 200, "Customer name")
                ?? throw new RetailException(400, "Customer name is required for a manual return.");
            var customerPhone = OrderRules.Optional(request.CustomerPhone, 32, "Customer phone");
            var nowManual = timeProvider.GetUtcNow().ToUniversalTime();
            var manualEntity = new OrderReturn
            {
                Id = Guid.CreateVersion7(), OrderId = null, OrderItemId = null, UnitId = null,
                RefundAmount = refund, Reason = request.Reason.Trim(), Category = category, IsManual = true,
                ItemCode = itemCode, ItemName = itemName ?? itemCode,
                CustomerName = customerName, CustomerPhone = customerPhone,
                Status = ReturnStatus.PendingInspection, CreatedByUserAccountId = actorId, CreatedAtUtc = nowManual
            };
            db.OrderReturns.Add(manualEntity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(manualEntity, includeContact);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<ReturnView> InspectReturnAsync(Guid id, ReturnInspectRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        var condition = request.Condition?.Trim();
        if (condition is not ("New" or "Used" or "Open Box" or "Scrap"))
            throw new RetailException(400, "Inspection condition must be New, Used, Open Box, or Scrap.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM order_returns WHERE id = {id} FOR UPDATE", cancellationToken);
            var entity = await db.OrderReturns.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
                ?? throw new RetailException(404, "Return was not found.");
            if (entity.RowVersion != request.RowVersion) throw new RetailException(409, "The return was changed by another user.");
            if (entity.Status != ReturnStatus.PendingInspection) throw new RetailException(409, "Only a pending return can be inspected.");
            var now = timeProvider.GetUtcNow().ToUniversalTime();

            entity.Status = ReturnStatus.Inspected; entity.InspectionCondition = condition; entity.InspectionNotes = request.Notes?.Trim();
            entity.InspectedByUserAccountId = actorId; entity.InspectedAtUtc = now; entity.RowVersion++;

            if (entity.OrderId is Guid orderId && entity.OrderItemId is Guid orderItemId && entity.UnitId is Guid unitId)
            {
                await db.LockOrderAsync(orderId, cancellationToken);
                var order = await db.Orders.WithDetails().SingleAsync(item => item.Id == orderId, cancellationToken);
                var item = order.Items.Single(entry => entry.Id == orderItemId);
                var unit = await db.Units.SingleAsync(entry => entry.Id == unitId, cancellationToken);

                unit.InspectionCondition = condition;
                unit.Status = condition == "Scrap" ? UnitStatus.Scrapped : UnitStatus.Available;
                unit.AssemblyId = null; unit.RowVersion++;
                if (item.AssemblyId is not null)
                {
                    var assembly = await db.Assemblies.SingleOrDefaultAsync(entry => entry.Id == item.AssemblyId, cancellationToken);
                    if (assembly is not null && assembly.Status == AssemblyStatus.Sold)
                    {
                        assembly.Status = AssemblyStatus.Disassembled;
                        assembly.UpdatedAtUtc = now; assembly.RowVersion++;
                    }
                }
                var orderRefundable = Math.Max(0m, order.PaidAmount - order.RefundedAmount);
                if (entity.RefundAmount > orderRefundable)
                    throw new RetailException(409, $"Refund amount ({entity.RefundAmount:0.##}) exceeds remaining paid amount ({orderRefundable:0.##}).");
                order.RefundedAmount = decimal.Round(order.RefundedAmount + entity.RefundAmount, 2);
                if (order.PaidAmount > 0 && order.RefundedAmount >= order.PaidAmount) order.PaymentStatus = PaymentStatus.Refunded;
                order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Inspected", Notes = $"{condition} · refund {entity.RefundAmount}", ActorUserAccountId = actorId, CreatedAtUtc = now });
                order.UpdatedAtUtc = now; order.RowVersion++;

                if (entity.RefundAmount > 0)
                    await MoneyLedger.PostOutAsync(db, request.RefundAccountId, MoneyAccountKind.Cash, new MoneyEntry(MoneySource.Refund, entity.Id,
                        entity.RefundAmount, order.Reference, null, BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
                await WarrantyRegistry.VoidForUnitAsync(db, order.Id, unit.Id, "Returned", actorId, now, cancellationToken);
                await PartnerEarningsPosting.ReverseForReturnAsync(db, entity, item, unit.Id, condition, now, cancellationToken);
            }
            else if (entity.RefundAmount > 0)
            {
                var reference = entity.ItemCode ?? entity.CustomerName ?? "Manual return";
                await MoneyLedger.PostOutAsync(db, request.RefundAccountId, MoneyAccountKind.Cash, new MoneyEntry(MoneySource.Refund, entity.Id,
                    entity.RefundAmount, reference, entity.Reason, BusinessDay.Of(now, businessZone), actorId, now), cancellationToken);
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<ReturnView> RejectReturnAsync(Guid id, ReturnRejectRequest request, Guid actorId, bool includeContact = true, CancellationToken cancellationToken = default)
    {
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
            if (entity.UnitId is Guid unitId)
            {
                var unit = await db.Units.SingleAsync(entry => entry.Id == unitId, cancellationToken);
                unit.Status = UnitStatus.Sold; unit.RowVersion++;
            }
            entity.Status = ReturnStatus.Rejected; entity.InspectionNotes = request.Notes?.Trim();
            entity.InspectedByUserAccountId = actorId; entity.InspectedAtUtc = now; entity.RowVersion++;
            if (entity.OrderId is Guid orderId)
            {
                await db.LockOrderAsync(orderId, cancellationToken);
                var order = await db.Orders.Include(item => item.Events).SingleAsync(item => item.Id == orderId, cancellationToken);
                order.Events.Add(new OrderEvent { Id = Guid.CreateVersion7(), EventType = "Return:Rejected", Notes = request.Notes?.Trim(), ActorUserAccountId = actorId, CreatedAtUtc = now });
                order.UpdatedAtUtc = now; order.RowVersion++;
            }
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return MapReturn(entity, includeContact);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    internal static string? ValidateCategory(string? category)
    {
        if (string.IsNullOrWhiteSpace(category)) return null;
        var trimmed = category.Trim();
        return trimmed is ReturnCategory.Warranty or ReturnCategory.Damaged or ReturnCategory.NotReceived
            ? trimmed
            : throw new RetailException(400, "Return category must be Warranty, Damaged, or NotReceived.");
    }

    private static ReturnView MapReturn(OrderReturn entity, bool includeContact = true) => new(entity.Id, entity.OrderId, entity.OrderItemId,
        entity.UnitId, entity.RefundAmount, entity.Reason, entity.Status, entity.InspectionCondition,
        entity.InspectionNotes, entity.InspectedByUserAccountId, entity.InspectedAtUtc, entity.CreatedAtUtc, entity.RowVersion,
        entity.Category, entity.IsManual, entity.ItemCode, entity.ItemName, entity.CustomerName,
        includeContact ? entity.CustomerPhone : (entity.CustomerPhone is null ? null : WarrantyRules.MaskPhone(entity.CustomerPhone)));
}
