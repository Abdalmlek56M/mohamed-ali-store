using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Partner earning entries written inside the Sales transactions (order completion, return inspection).</summary>
internal static class PartnerEarningsPosting
{
    /// <summary>
    /// Creates partner earnings for a completed order: every sold unit that has a financing partner earns that partner's share
    /// (unit percent, else the partner default). Explicit loss sharing becomes a recoverable balance, which is then offset.
    /// Idempotent per component/partner.
    /// </summary>
    public static async Task PostForOrderAsync(RetailDbContext db, StoreOrder order, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var inspectedReturns = (await db.OrderReturns.AsNoTracking()
            .Where(entry => entry.OrderId == order.Id && entry.Status == ReturnStatus.Inspected)
            .Select(entry => new { entry.OrderItemId, entry.UnitId })
            .ToListAsync(cancellationToken))
            .Select(entry => (entry.OrderItemId, entry.UnitId))
            .ToHashSet();
        var allUnitIds = order.Items.SelectMany(item => item.Components).Select(component => component.UnitId).Distinct().ToList();
        var units = await db.Units.AsNoTracking().Where(unit => allUnitIds.Contains(unit.Id) && unit.PartnerId != null)
            .ToDictionaryAsync(unit => unit.Id, cancellationToken);
        if (units.Count == 0) return;
        var partnerIds = units.Values.Select(unit => unit.PartnerId!.Value).Distinct().OrderBy(id => id).ToList();
        foreach (var partnerId in partnerIds)
            await db.LockPartnerAsync(partnerId, cancellationToken);

        var partners = await db.Partners.AsNoTracking().Where(partner => partnerIds.Contains(partner.Id)).ToDictionaryAsync(partner => partner.Id, cancellationToken);
        var existing = (await db.PartnerEarnings.AsNoTracking()
                .Where(earning => earning.OrderId == order.Id)
                .Select(earning => new { earning.OrderItemComponentId, earning.PartnerId })
                .ToListAsync(cancellationToken))
            .Select(entry => (entry.OrderItemComponentId, entry.PartnerId))
            .ToHashSet();

        var assemblyIds = order.Items.Select(item => item.AssemblyId).OfType<Guid>().Distinct().ToList();
        var directExpenses = await db.Expenses.AsNoTracking()
            .Where(expense => expense.Classification == ExpenseClassification.Direct &&
                (expense.OrderId == order.Id ||
                 (expense.UnitId != null && allUnitIds.Contains(expense.UnitId.Value)) ||
                 (expense.AssemblyId != null && assemblyIds.Contains(expense.AssemblyId.Value))))
            .ToListAsync(cancellationToken);
        var expenseTargets = order.Items.SelectMany(item => item.Components.Select(component =>
            new PartnerRules.OrderComponentExpenseTarget(component.Id, component.UnitId, item.AssemblyId,
                Math.Max(0m, component.RevenueAmount - component.DiscountAmount)))).ToList();
        var extraDirectByComponent = PartnerRules.AllocateDirectExpenses(order.Id, expenseTargets, directExpenses);

        var added = new List<PartnerEarning>();
        foreach (var item in order.Items)
        {
            var components = item.Components.ToList();
            IReadOnlyList<decimal>? assemblyOfferRevenues = null;
            var hasOfficialOffer = item.OfferId is not null && item.OfferUnitPrice is not null && item.OfferDiscountAmount is > 0m;
            if (hasOfficialOffer && item.AssemblyId is not null && item.UnitId is null && components.Count > 0)
            {
                var lineOfferTotal = decimal.Round(item.OfferUnitPrice!.Value * item.Quantity, 2);
                assemblyOfferRevenues = AllocationMath.AllocateAmount(lineOfferTotal, components.Select(c => c.AllocationPercent).ToList());
            }

            for (var index = 0; index < components.Count; index++)
            {
                var component = components[index];
                if (inspectedReturns.Contains((item.Id, component.UnitId))) continue;
                if (!units.TryGetValue(component.UnitId, out var unit)) continue;
                var partner = partners[unit.PartnerId!.Value];
                var percent = PartnerRules.EffectivePercent(unit.PartnerPercentOverride, partner.DefaultPercent);
                if (percent <= 0 || !existing.Add((component.Id, partner.Id))) continue;
                var directExpense = decimal.Round(component.DirectExpenseAmount + extraDirectByComponent.GetValueOrDefault(component.Id, 0m), 2);
                var profit = PartnerRules.FinancedUnitNetProfit(component.RevenueAmount, component.DiscountAmount, directExpense, component.CostAmount);
                var promotionalLoss = 0m;
                if (hasOfficialOffer)
                {
                    var effectiveOfferRevenue = assemblyOfferRevenues is not null
                        ? assemblyOfferRevenues[index]
                        : item.OfferUnitPrice!.Value;
                    if (component.CostAmount > effectiveOfferRevenue)
                        promotionalLoss = decimal.Round(component.CostAmount - effectiveOfferRevenue, 2);
                }
                added.Add(new PartnerEarning
                {
                    Id = Guid.CreateVersion7(), PartnerId = partner.Id, OrderItemId = item.Id, OrderItemComponentId = component.Id,
                    UnitId = component.UnitId, OrderId = order.Id, Percent = percent, LossSharingEnabled = partner.LossSharingEnabled,
                    RevenueAmount = component.RevenueAmount, DiscountAmount = component.DiscountAmount,
                    DirectExpenseAmount = directExpense, CostAmount = component.CostAmount,
                    GrossProfit = profit, Amount = PartnerRules.ShareForSale(profit, percent, partner.LossSharingEnabled, promotionalLoss),
                    Status = EarningStatus.Outstanding, CreatedAtUtc = now
                });
            }
        }
        await SaveAndApplyAsync(db, added, now, cancellationToken);
    }

    /// <summary>Adds new earnings (losses turned into recoverable balances), saves, then offsets the recoverable balances.</summary>
    public static async Task SaveAndApplyAsync(RetailDbContext db, IReadOnlyList<PartnerEarning> added, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var partnerIds = added.Select(item => item.PartnerId).Distinct().OrderBy(id => id).ToList();
        foreach (var partnerId in partnerIds)
            await db.LockPartnerAsync(partnerId, cancellationToken);

        db.PartnerEarnings.AddRange(added);
        foreach (var loss in added.Where(item => item.Amount < 0))
        {
            db.PartnerAdjustments.Add(new PartnerAdjustment
            {
                Id = Guid.CreateVersion7(), PartnerId = loss.PartnerId, PartnerEarningId = loss.Id,
                Amount = loss.Amount, AppliedAmount = 0, Status = AdjustmentStatus.Open,
                Reason = "Loss sharing converted to recoverable partner balance", CreatedAtUtc = now
            });
            loss.Status = EarningStatus.Reversed;
            loss.ReversedAtUtc = now;
            loss.ReversalReason = "Converted to recoverable balance under explicit loss sharing";
        }
        await db.SaveChangesAsync(cancellationToken);
        foreach (var partnerId in partnerIds)
            await ApplyRecoverableAsync(db, partnerId, cancellationToken);
    }

    /// <summary>
    /// Reverses the earnings of a returned unit. Settled profits become recoverable, and previously offset losses
    /// become payable again. Open loss balances for this sale are closed with their applied amounts intact.
    /// </summary>
    public static async Task ReverseForReturnAsync(RetailDbContext db, OrderReturn orderReturn, OrderItem item, Guid unitId,
        string condition, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var unitEarnings = db.PartnerEarnings.Where(entry => entry.OrderItemId == item.Id && entry.UnitId == unitId
            && (entry.Status != EarningStatus.Reversed || entry.Amount < 0));
        var partnerIds = await unitEarnings.AsNoTracking()
            .Select(entry => entry.PartnerId)
            .Distinct()
            .OrderBy(id => id)
            .ToListAsync(cancellationToken);
        if (partnerIds.Count == 0) return;
        foreach (var partnerId in partnerIds)
            await db.LockPartnerAsync(partnerId, cancellationToken);

        var earnings = await unitEarnings.ToListAsync(cancellationToken);
        var touchedPartners = new HashSet<Guid>();
        foreach (var earning in earnings.Where(entry => entry.Amount >= 0 && entry.Status != EarningStatus.Reversed))
        {
            var settled = decimal.Round(earning.PaidAmount + earning.OffsetAmount, 2);
            if (settled > 0)
            {
                db.PartnerAdjustments.Add(new PartnerAdjustment
                {
                    Id = Guid.CreateVersion7(), PartnerId = earning.PartnerId,
                    PartnerEarningId = earning.Id, OrderReturnId = orderReturn.Id,
                    Amount = -settled, AppliedAmount = 0, Status = AdjustmentStatus.Open,
                    Reason = $"Return recovery for {item.Name}", CreatedAtUtc = now
                });
            }
            earning.Status = EarningStatus.Reversed;
            earning.ReversedAtUtc = now;
            earning.ReversalReason = $"Order return {orderReturn.Id} ({condition})";
            touchedPartners.Add(earning.PartnerId);
        }
        var lossEarnings = earnings.Where(entry => entry.Amount < 0).ToDictionary(entry => entry.Id);
        var lossIds = lossEarnings.Keys.ToList();
        if (lossIds.Count > 0)
        {
            var recordedLosses = await db.PartnerAdjustments
                .Where(entry => entry.PartnerEarningId != null && lossIds.Contains(entry.PartnerEarningId.Value)
                    && entry.OrderReturnId == null && entry.Amount < 0
                    && (entry.Status == AdjustmentStatus.Open || entry.Status == AdjustmentStatus.Applied))
                .ToListAsync(cancellationToken);
            foreach (var loss in recordedLosses)
            {
                var earning = lossEarnings[loss.PartnerEarningId!.Value];
                if (loss.PartnerId != earning.PartnerId) continue;
                loss.Status = AdjustmentStatus.Reversed;
                loss.OrderReturnId = orderReturn.Id;
                var previouslyOffset = -loss.AppliedAmount;
                if (previouslyOffset > 0)
                {
                    db.PartnerEarnings.Add(new PartnerEarning
                    {
                        Id = Guid.CreateVersion7(), PartnerId = loss.PartnerId, OrderId = orderReturn.OrderId, UnitId = unitId,
                        Amount = previouslyOffset, Status = EarningStatus.Outstanding, CreatedAtUtc = now
                    });
                }
                touchedPartners.Add(loss.PartnerId);
            }
        }
        await db.SaveChangesAsync(cancellationToken);
        foreach (var partnerId in touchedPartners.OrderBy(id => id))
            await ApplyRecoverableAsync(db, partnerId, cancellationToken);
    }

    private static async Task ApplyRecoverableAsync(RetailDbContext db, Guid partnerId, CancellationToken cancellationToken)
    {
        await db.LockPartnerAsync(partnerId, cancellationToken);
        var adjustments = await db.PartnerAdjustments
            .Where(item => item.PartnerId == partnerId && item.Status == AdjustmentStatus.Open && item.Amount < 0)
            .OrderBy(item => item.CreatedAtUtc).ToListAsync(cancellationToken);
        if (adjustments.Count == 0) return;
        var earnings = await db.PartnerEarnings
            .Where(item => item.PartnerId == partnerId && item.Status == EarningStatus.Outstanding && item.Amount > 0)
            .OrderBy(item => item.CreatedAtUtc).ToListAsync(cancellationToken);
        foreach (var adjustment in adjustments)
        {
            var remaining = decimal.Round(-(adjustment.Amount - adjustment.AppliedAmount), 2);
            foreach (var earning in earnings)
            {
                if (remaining <= 0) break;
                var due = decimal.Round(earning.Amount - earning.PaidAmount - earning.OffsetAmount, 2);
                if (due <= 0) continue;
                var offset = Math.Min(due, remaining);
                earning.OffsetAmount += offset;
                adjustment.AppliedAmount -= offset;
                remaining -= offset;
                if (earning.PaidAmount + earning.OffsetAmount >= earning.Amount) earning.Status = EarningStatus.Paid;
            }
            if (decimal.Round(adjustment.Amount - adjustment.AppliedAmount, 2) >= 0) adjustment.Status = AdjustmentStatus.Applied;
        }
    }
}
