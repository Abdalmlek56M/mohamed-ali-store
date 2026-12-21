using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Checks a coupon code against an order and puts its discount on eligible lines; shared by checkout, cart, POS and the "try code" endpoint.</summary>
internal static class CouponRedemption
{
    internal sealed record LineEvaluation(
        Coupon? Coupon,
        CouponCheckView View,
        List<OrderItem> EligibleLines,
        decimal[]? PlannedShares);

    /// <summary>
    /// Standalone "try this code" check against a numeric total (and optional offer-excluded eligible total).
    /// Uses count the coupon's orders that are not cancelled; "once per customer" matches normalized phone OR signed-in customer account.
    /// </summary>
    public static async Task<(Coupon? Coupon, CouponCheckView View)> CheckAsync(
        RetailDbContext db,
        string? code,
        string? phone,
        decimal orderTotal,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        Guid? customerUserAccountId = null,
        bool hasOfferItems = false,
        decimal? eligibleOrderTotal = null)
    {
        var normalized = CouponRules.TryCode(code);
        var coupon = normalized is null ? null : await db.Coupons.SingleOrDefaultAsync(entry => entry.Code == normalized, cancellationToken);
        if (coupon is null) return (null, new CouponCheckView(normalized, 0m, CouponProblem.NotFound));

        var (uses, customerUses) = await CountUsesAsync(db, coupon, phone, customerUserAccountId, cancellationToken);
        var basicProblem = BasicProblem(coupon, now, uses, customerUses);
        if (basicProblem is not null)
            return (coupon, new CouponCheckView(coupon.Code, 0m, basicProblem));

        var excludedOffers = !coupon.AllowWithOffers && hasOfferItems;
        var effectiveTotal = orderTotal;
        if (excludedOffers)
        {
            if (eligibleOrderTotal is null or <= 0m)
                return (coupon, new CouponCheckView(coupon.Code, 0m, CouponProblem.NotCombinableWithOffers, EligibleSubtotal: 0m, ExcludedOfferLinesCount: 1));
            effectiveTotal = Math.Min(orderTotal, eligibleOrderTotal.Value);
        }

        if (coupon.MinOrderTotal is { } min && effectiveTotal < min)
            return (coupon, new CouponCheckView(coupon.Code, 0m, CouponProblem.BelowMinimum,
                EligibleSubtotal: excludedOffers ? effectiveTotal : null,
                ExcludedOfferLinesCount: excludedOffers ? 1 : 0));

        var discount = CouponRules.Discount(coupon, effectiveTotal);
        return (coupon, new CouponCheckView(coupon.Code, discount, null,
            EligibleSubtotal: excludedOffers ? effectiveTotal : null,
            ExcludedOfferLinesCount: excludedOffers ? 1 : 0));
    }

    /// <summary>
    /// Evaluates a coupon against concrete priced order lines, enforcing offer-stacking policy (<see cref="Coupon.AllowWithOffers"/>),
    /// per-customer identity (normalized phone OR signed-in customer account — never staff account), and per-unit cost protection
    /// without revealing unit cost or margin (<see cref="CouponProblem.DiscountNotAllowed"/>).
    /// </summary>
    public static async Task<LineEvaluation> EvaluateOnLinesAsync(
        RetailDbContext db,
        string? code,
        string? phone,
        Guid? customerUserAccountId,
        IReadOnlyList<OrderItem> items,
        Dictionary<OrderItem, LineUnitPlan> unitPlans,
        Dictionary<OrderItem, AppliedOfferSnapshot> appliedOffers,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var normalized = CouponRules.TryCode(code);
        var coupon = normalized is null ? null : await db.Coupons.SingleOrDefaultAsync(entry => entry.Code == normalized, cancellationToken);
        if (coupon is null)
            return new LineEvaluation(null, new CouponCheckView(normalized, 0m, CouponProblem.NotFound), [], null);

        var (uses, customerUses) = await CountUsesAsync(db, coupon, phone, customerUserAccountId, cancellationToken);
        var basicProblem = BasicProblem(coupon, now, uses, customerUses);
        if (basicProblem is not null)
            return new LineEvaluation(coupon, new CouponCheckView(coupon.Code, 0m, basicProblem), [], null);

        var eligibleLines = coupon.AllowWithOffers
            ? items.ToList()
            : items.Where(item => item.OfferDiscountAmount is not > 0m).ToList();
        var excludedOfferCount = items.Count - eligibleLines.Count;

        if (!coupon.AllowWithOffers && items.Count > 0 && eligibleLines.Count == 0)
        {
            return new LineEvaluation(coupon,
                new CouponCheckView(coupon.Code, 0m, CouponProblem.NotCombinableWithOffers, EligibleSubtotal: 0m, ExcludedOfferLinesCount: excludedOfferCount),
                eligibleLines, null);
        }

        var eligibleSubtotal = decimal.Round(eligibleLines.Sum(item => Math.Max(0m, item.LineTotal - item.DiscountAmount)), 2);
        decimal? reportedEligibleSubtotal = excludedOfferCount > 0 ? eligibleSubtotal : null;

        if (coupon.MinOrderTotal is { } min && eligibleSubtotal < min)
        {
            return new LineEvaluation(coupon,
                new CouponCheckView(coupon.Code, 0m, CouponProblem.BelowMinimum, EligibleSubtotal: reportedEligibleSubtotal, ExcludedOfferLinesCount: excludedOfferCount),
                eligibleLines, null);
        }

        var rawDiscount = CouponRules.Discount(coupon, eligibleSubtotal);
        if (rawDiscount <= 0m)
        {
            return new LineEvaluation(coupon,
                new CouponCheckView(coupon.Code, 0m, null, EligibleSubtotal: reportedEligibleSubtotal, ExcludedOfferLinesCount: excludedOfferCount),
                eligibleLines, new decimal[eligibleLines.Count]);
        }

        var maxPerLine = new decimal[eligibleLines.Count];
        for (var i = 0; i < eligibleLines.Count; i++)
        {
            var line = eligibleLines[i];
            if (unitPlans.TryGetValue(line, out var plan))
            {
                appliedOffers.TryGetValue(line, out var offer);
                maxPerLine[i] = OrderDrafting.MaxSafeAdditionalDiscount(line, plan, offer);
            }
            else
            {
                maxPerLine[i] = Math.Max(0m, decimal.Round(line.LineTotal - line.DiscountAmount, 2));
            }
        }

        var planned = OrderDrafting.PlanCappedOrderDiscount(eligibleLines, rawDiscount, maxPerLine);
        if (planned is null)
        {
            // P05-DEC-03: Never truncate to exact cost headroom (would leak unit cost); reject with a customer-safe code.
            return new LineEvaluation(coupon,
                new CouponCheckView(coupon.Code, 0m, CouponProblem.DiscountNotAllowed, EligibleSubtotal: reportedEligibleSubtotal, ExcludedOfferLinesCount: excludedOfferCount),
                eligibleLines, null);
        }

        // Double-check every eligible line's post-coupon per-unit floor after rounding.
        for (var i = 0; i < eligibleLines.Count; i++)
        {
            if (planned[i] <= 0m) continue;
            var line = eligibleLines[i];
            if (unitPlans.TryGetValue(line, out var plan))
            {
                appliedOffers.TryGetValue(line, out var offer);
                if (!OrderDrafting.AreAllUnitsAboveFloor(line, plan, offer, decimal.Round(line.DiscountAmount + planned[i], 2)))
                {
                    return new LineEvaluation(coupon,
                        new CouponCheckView(coupon.Code, 0m, CouponProblem.DiscountNotAllowed, EligibleSubtotal: reportedEligibleSubtotal, ExcludedOfferLinesCount: excludedOfferCount),
                        eligibleLines, null);
                }
            }
        }

        return new LineEvaluation(coupon,
            new CouponCheckView(coupon.Code, rawDiscount, null, EligibleSubtotal: reportedEligibleSubtotal, ExcludedOfferLinesCount: excludedOfferCount),
            eligibleLines, planned);
    }

    /// <summary>
    /// Applies <paramref name="code"/> to a new order inside the caller's transaction: the coupon row is locked so two orders cannot
    /// take its last use or bypass OncePerCustomer concurrently; a code that does not work throws 400 on <c>couponCode</c>.
    /// Call before <see cref="OrderDrafting.NewOrder"/>; then <see cref="Stamp"/> the order.
    /// </summary>
    public static async Task<(Coupon Coupon, decimal Discount)?> RedeemAsync(
        RetailDbContext db,
        string? code,
        string? phone,
        Guid? customerUserAccountId,
        List<OrderItem> items,
        Dictionary<OrderItem, LineUnitPlan> unitPlans,
        Dictionary<OrderItem, AppliedOfferSnapshot> appliedOffers,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(code)) return null;
        var normalized = CouponRules.TryCode(code) ?? throw CouponRules.Rejected(CouponProblem.NotFound);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM coupons WHERE code = {normalized} FOR UPDATE", cancellationToken);
        var evaluation = await EvaluateOnLinesAsync(db, normalized, phone, customerUserAccountId, items, unitPlans, appliedOffers, now, cancellationToken);
        if (evaluation.View.Problem is not null) throw CouponRules.Rejected(evaluation.View.Problem);
        if (evaluation.PlannedShares is not null)
        {
            for (var i = 0; i < evaluation.EligibleLines.Count; i++)
                evaluation.EligibleLines[i].DiscountAmount = decimal.Round(evaluation.EligibleLines[i].DiscountAmount + evaluation.PlannedShares[i], 2);
        }
        return (evaluation.Coupon!, evaluation.View.Discount);
    }

    public static void Stamp(StoreOrder order, (Coupon Coupon, decimal Discount)? redeemed)
    {
        if (redeemed is not { } used) return;
        order.CouponId = used.Coupon.Id;
        order.CouponCode = used.Coupon.Code;
        order.CouponDiscount = used.Discount;
    }

    private static async Task<(int Uses, int CustomerUses)> CountUsesAsync(
        RetailDbContext db,
        Coupon coupon,
        string? phone,
        Guid? customerUserAccountId,
        CancellationToken cancellationToken)
    {
        var orders = db.Orders.Where(order => order.CouponId == coupon.Id && order.Status != OrderStatus.Cancelled);
        var uses = await orders.CountAsync(cancellationToken);
        if (!coupon.OncePerCustomer) return (uses, 0);

        var digits = OrderRules.TryPhone(phone);
        int customerUses;
        if (digits is not null && customerUserAccountId is Guid accountId)
        {
            customerUses = await orders.CountAsync(
                order => order.PhoneNumber == digits || order.UserAccountId == accountId,
                cancellationToken);
        }
        else if (digits is not null)
        {
            customerUses = await orders.CountAsync(order => order.PhoneNumber == digits, cancellationToken);
        }
        else if (customerUserAccountId is Guid accountIdOnly)
        {
            customerUses = await orders.CountAsync(order => order.UserAccountId == accountIdOnly, cancellationToken);
        }
        else
        {
            customerUses = 0;
        }
        return (uses, customerUses);
    }

    private static string? BasicProblem(Coupon coupon, DateTimeOffset now, int uses, int customerUses)
    {
        if (!coupon.IsActive) return CouponProblem.Inactive;
        if (coupon.StartsAtUtc is { } start && now < start) return CouponProblem.NotStarted;
        if (coupon.EndsAtUtc is { } end && now >= end) return CouponProblem.Expired;
        if (coupon.MaxUses is { } max && uses >= max) return CouponProblem.UsedUp;
        if (coupon.OncePerCustomer && customerUses > 0) return CouponProblem.AlreadyUsed;
        return null;
    }
}
