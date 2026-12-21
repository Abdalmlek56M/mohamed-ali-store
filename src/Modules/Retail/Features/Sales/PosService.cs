using System.Security.Cryptography;
using System.Text.Json;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Store sales (POS): eligible official offers auto-apply when no manual sale price is entered (P05-DEC-01) and are exempt
/// from the staff discount cap; manual prices and extra discounts follow permissions and per-unit cost protection (P05-DEC-03);
/// coupons evaluate against the customer's normalized phone only — never the cashier's staff account (P05-DEC-04).
/// </summary>
public sealed class PosService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, TimeZoneInfo businessZone)
{
    /// <summary>Totals, cost/profit (with cost permission only), warnings and split-build returning parts; saves nothing.</summary>
    public async Task<PosPreview> PreviewAsync(PosSaleRequest request, PosPolicy policy, bool includeCosts,
        CancellationToken cancellationToken = default, Func<Guid, long, CancellationToken, Task<PosSupplierBuyer>>? resolveSupplier = null)
    {
        var supplier = await PosSupplierSelection.ResolveAsync(request, resolveSupplier, cancellationToken);
        var customer = PosSupplierSelection.CustomerOf(request, supplier);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var priced = await PriceAsync(db, request, policy, now, cancellationToken);
        var items = priced.Items;
        var offerDiscountTotal = decimal.Round(items.Sum(item => item.OfferDiscountAmount ?? 0m), 2);
        var preCouponDiscount = decimal.Round(items.Sum(item => item.DiscountAmount), 2);
        var staffDiscount = decimal.Round(preCouponDiscount - offerDiscountTotal, 2);

        CouponCheckView? coupon = null;
        if (!string.IsNullOrWhiteSpace(request.CouponCode))
        {
            var eval = await CouponRedemption.EvaluateOnLinesAsync(db, request.CouponCode, customer?.Phone,
                customerUserAccountId: null, items, priced.Units, priced.AppliedOffers, now, cancellationToken);
            coupon = eval.View;
            if (eval.View.Problem is null && eval.PlannedShares is not null)
            {
                for (var i = 0; i < eval.EligibleLines.Count; i++)
                    eval.EligibleLines[i].DiscountAmount = decimal.Round(eval.EligibleLines[i].DiscountAmount + eval.PlannedShares[i], 2);
            }
        }

        var lines = new List<PosPreviewLine>();
        var warnings = new List<string>();
        var financed = new List<(Guid PartnerId, decimal? Percent, decimal Profit, decimal PromotionalLoss)>();
        var hasMissingSerials = false;
        var addedMinimumPriceWarning = false;
        foreach (var item in items)
        {
            var plan = priced.Units[item];
            var units = plan.Units;
            if (units.Any(unit => !unit.HasSerial)) hasMissingSerials = true;
            var cost = units.Sum(unit => unit.AcquisitionCost);
            var sale = decimal.Round(item.LineTotal - item.DiscountAmount, 2);
            var unitProfits = PartnerRules.SplitProfitByCost(sale - cost, units.Select(unit => unit.AcquisitionCost).ToList());
            var hasOfficialOffer = item.OfferId is not null && item.OfferUnitPrice is not null && item.OfferDiscountAmount is > 0m;
            IReadOnlyList<decimal>? assemblyOfferRevenues = null;
            if (hasOfficialOffer && !plan.EqualUnits && units.Count > 0)
            {
                var lineOfferTotal = decimal.Round(item.OfferUnitPrice!.Value * item.Quantity, 2);
                var percents = plan.Percents.Count == units.Count ? plan.Percents : AllocationMath.DefaultAllocations(units.Select(u => u.AcquisitionCost).ToList());
                assemblyOfferRevenues = AllocationMath.AllocateAmount(lineOfferTotal, percents);
            }
            for (var index = 0; index < units.Count; index++)
            {
                if (units[index].PartnerId is not Guid partnerId) continue;
                var promoLoss = 0m;
                if (hasOfficialOffer)
                {
                    var effectiveOfferRev = assemblyOfferRevenues is not null ? assemblyOfferRevenues[index] : item.OfferUnitPrice!.Value;
                    if (units[index].AcquisitionCost > effectiveOfferRev)
                        promoLoss = decimal.Round(units[index].AcquisitionCost - effectiveOfferRev, 2);
                }
                financed.Add((partnerId, units[index].PartnerPercentOverride, unitProfits[index], promoLoss));
            }

            priced.AppliedOffers.TryGetValue(item, out var appliedOffer);
            var belowFloor = !OrderDrafting.AreAllUnitsAboveFloor(item, plan, appliedOffer, item.DiscountAmount);
            var belowCost = includeCosts && (sale < cost || belowFloor);
            if (includeCosts && sale < cost)
                warnings.Add($"{item.Name} ({item.Code}) is sold below its cost.");
            else if (!includeCosts && !policy.UnlimitedDiscount && belowFloor && !addedMinimumPriceWarning)
            {
                warnings.Add(OrderDrafting.BelowMinimumPriceMessage);
                addedMinimumPriceWarning = true;
            }

            lines.Add(new PosPreviewLine(
                item.Name,
                item.Code,
                item.Quantity,
                item.UnitPrice,
                decimal.Round(sale / item.Quantity, 2),
                includeCosts ? cost : null,
                belowCost,
                item.OfferUnitPrice,
                item.OfferDiscountAmount,
                item.OfferId,
                item.OfferTitleArSnapshot,
                item.OfferTitleEnSnapshot,
                appliedOffer?.EndsAtUtc));
        }

        var linesTotal = items.Sum(item => item.LineTotal);
        try { OrderRules.EnsureDiscountAllowed(linesTotal - offerDiscountTotal, staffDiscount, policy.MaxDiscountPercent, policy.UnlimitedDiscount); }
        catch (RetailException exception) { warnings.Add(exception.Message); }

        var subtotal = decimal.Round(linesTotal - preCouponDiscount - (coupon?.Discount ?? 0m), 2);
        var fulfillment = OrderRules.Fulfillment(request.FulfillmentMethod);
        var fee = ShippingOf(request, fulfillment, policy).Fee;
        var costTotal = lines.Sum(line => line.Cost ?? 0m);

        var evaluatedPhone = OrderRules.TryPhone(customer?.Phone);
        var previousPhone = OrderRules.TryPhone(request.PreviousPhone);
        var phoneChanged = (!string.IsNullOrWhiteSpace(request.PreviousPhone) || previousPhone is not null)
            && !string.Equals(previousPhone, evaluatedPhone, StringComparison.Ordinal);
        var couponDiscountChanged = request.ExpectedCouponDiscount is decimal expectedCouponDisc
            && expectedCouponDisc != (coupon?.Discount ?? 0m);
        var subtotalChanged = request.ExpectedSubtotal is decimal expectedSubtotal && expectedSubtotal != subtotal;
        var couponChanged = !string.IsNullOrWhiteSpace(request.CouponCode)
            && (phoneChanged || couponDiscountChanged || (coupon?.Problem is not null && request.ExpectedCouponDiscount is > 0m));
        var couponChangeReason = couponChanged
            ? (coupon?.Problem ?? (couponDiscountChanged ? "DiscountUpdated" : "ReevaluatedForPhone"))
            : null;
        var requiresConfirmation = subtotalChanged || couponDiscountChanged || (couponChanged && coupon?.Problem is not null);

        return new PosPreview(
            lines, linesTotal, preCouponDiscount, subtotal, fee, subtotal + fee,
            includeCosts ? costTotal : null,
            includeCosts ? subtotal - costTotal : null,
            warnings,
            await ReturningPartsAsync(db, items, cancellationToken),
            includeCosts ? await PartnerSharesAsync(db, financed, cancellationToken) : null,
            coupon,
            await BlacklistService.AnyMatchAsync(db, evaluatedPhone, OrderRules.TryEmail(customer?.Email), null, cancellationToken),
            hasMissingSerials,
            offerDiscountTotal,
            staffDiscount,
            evaluatedPhone,
            couponChanged,
            couponChangeReason,
            requiresConfirmation);
    }

    public async Task<OrderView> SellAsync(PosSaleRequest request, PosPolicy policy, Guid actorId, CancellationToken cancellationToken = default,
        bool includeContact = false, bool includeCosts = false, Func<CancellationToken, Task>? validateLeadSource = null,
        Func<Guid, long, CancellationToken, Task<PosSupplierBuyer>>? resolveSupplier = null)
    {
        var idempotencyKey = OrderRules.OptionalIdempotencyKey(request.IdempotencyKey);
        var requestHash = idempotencyKey is null ? null : Convert.ToHexStringLower(SHA256.HashData(
            JsonSerializer.SerializeToUtf8Bytes(new { Actor = actorId, Request = request with { IdempotencyKey = null } })));
        if (request.ExpectedSubtotal is decimal expectedCheck && (expectedCheck < 0m || decimal.Round(expectedCheck, 2) != expectedCheck))
            throw new RetailException(400, "The expected subtotal must be zero or more.");
        if (request.ExpectedCouponDiscount is decimal expectedCouponCheck && (expectedCouponCheck < 0m || decimal.Round(expectedCouponCheck, 2) != expectedCouponCheck))
            throw new RetailException(400, "The expected coupon discount must be zero or more.");
        var fulfillment = OrderRules.Fulfillment(request.FulfillmentMethod);
        var address = OrderRules.Address(request.Address, fulfillment);
        var (usage, usageNote) = OrderUsage.Parse(request.Usage, request.UsageNote);
        var shipping = ShippingOf(request, fulfillment, policy);
        var payments = (request.Payments ?? [])
            .Select(payment => (Method: OrderRules.PaymentMethod(payment.Method, OrderChannel.Store), payment.Amount, payment.MoneyAccountId)).ToList();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (idempotencyKey is not null)
            {
                await OrderDrafting.LockCreationKeyAsync(db, idempotencyKey, cancellationToken);
                var existing = await db.Orders.AsNoTracking().WithDetails()
                    .SingleOrDefaultAsync(order => order.CheckoutIdempotencyKey == idempotencyKey, cancellationToken);
                if (existing is not null)
                {
                    if (existing.Channel != OrderChannel.Store || !string.Equals(existing.CheckoutRequestHash, requestHash, StringComparison.Ordinal))
                    {
                        throw new RetailException(409, "This idempotency key was already used for a different order.",
                            extensions: new Dictionary<string, object?> { ["code"] = "IDEMPOTENCY_KEY_CONFLICT" });
                    }
                    await transaction.CommitAsync(cancellationToken);
                    return OrderMapping.ToView(existing, includeContact, includeCosts);
                }
            }

            if (validateLeadSource is not null) await validateLeadSource(cancellationToken);
            var supplier = await PosSupplierSelection.ResolveAsync(request, resolveSupplier, cancellationToken);
            var customer = PosSupplierSelection.CustomerOf(request, supplier);
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var priced = await PriceAsync(db, request, policy, now, cancellationToken);
            var items = priced.Items;
            var linesTotal = items.Sum(item => item.LineTotal);
            var offerDiscountTotal = decimal.Round(items.Sum(item => item.OfferDiscountAmount ?? 0m), 2);
            var staffDiscount = decimal.Round(items.Sum(item => item.DiscountAmount) - offerDiscountTotal, 2);

            // P05-DEC-01: Official offer discounts are exempt from the employee cap; only extra staff/manual discounts count.
            OrderRules.EnsureDiscountAllowed(linesTotal - offerDiscountTotal, staffDiscount, policy.MaxDiscountPercent, policy.UnlimitedDiscount);

            // P05-DEC-04: POS NEVER uses the cashier's staff actorId as the customer identity for coupons.
            (Coupon Coupon, decimal Discount)? coupon;
            try
            {
                coupon = await CouponRedemption.RedeemAsync(db, request.CouponCode, customer?.Phone,
                    customerUserAccountId: null, items, priced.Units, priced.AppliedOffers, now, cancellationToken);
            }
            catch (RetailException exception) when (request.ExpectedCouponDiscount is > 0m && exception.Errors?.ContainsKey("couponCode") == true)
            {
                throw PriceChanged(request, decimal.Round(linesTotal - offerDiscountTotal - staffDiscount, 2), 0m);
            }

            // P05-DEC-03: Without Sales.OverrideMinimumPrice, no piece may drop below its protected cost/approved-offer floor.
            if (!policy.UnlimitedDiscount)
                OrderDrafting.EnsureAllLinesAboveFloor(items, priced.Units, priced.AppliedOffers);

            var order = OrderDrafting.NewOrder(customer, fulfillment, address, OrderChannel.Store, items, shipping, now);
            order.PosSupplierId = supplier?.SellerId;
            order.PosSupplierPersonId = supplier?.PersonId;
            order.UserAccountId = supplier?.UserAccountId;
            CouponRedemption.Stamp(order, coupon);

            var subtotalChanged = request.ExpectedSubtotal is decimal expectedSubtotal && order.Subtotal != expectedSubtotal;
            var couponChanged = request.ExpectedCouponDiscount is decimal expectedCouponDiscount && order.CouponDiscount != expectedCouponDiscount;
            if (subtotalChanged || couponChanged)
                throw PriceChanged(request, order.Subtotal, order.CouponDiscount);

            order.CheckoutIdempotencyKey = idempotencyKey;
            order.CheckoutRequestHash = requestHash;
            order.PaymentMethod = payments.Select(payment => payment.Method).Distinct().Count() switch
            {
                0 => OrderPaymentMethod.Cash,
                1 => payments[0].Method,
                _ => OrderPaymentMethod.Split
            };
            order.LeadSource = OrderRules.Optional(request.LeadSource, 60, "Lead source");
            order.Usage = usage;
            order.UsageNote = usageNote;
            order.Notes = OrderRules.Optional(request.Notes, 2000, "Notes");
            order.IsBlacklisted = await BlacklistService.MatchesAsync(db, order, cancellationToken);
            order.Events.Add(OrderMapping.Event("OrderCreated", OrderChannel.Store, actorId, now));
            foreach (var payment in payments)
                await OrderPaymentService.RecordAsync(db, order, payment.Method, payment.MoneyAccountId, payment.Amount, null, actorId, now, businessZone, cancellationToken);
            if (request.Confirm)
            {
                OrderRules.EnsureCanConfirm(order);
                await OrderStockAllocator.ClaimAsync(db, order, cancellationToken);
                if (!policy.UnlimitedDiscount)
                    OrderDrafting.EnsureClaimedComponentsAboveFloor(order, priced.AppliedOffers);
                OrderRules.ValidateReservationHours(policy.Reservation.Hours);
                order.Status = OrderStatus.Confirmed;
                order.ReservedUntilUtc = now.AddHours(policy.Reservation.Hours);
                order.ReservationAutoRelease = policy.Reservation.AutoRelease;
                order.Events.Add(OrderMapping.Event($"Status:{OrderStatus.Confirmed}", null, actorId, now));
            }
            db.Orders.Add(order);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return OrderMapping.ToView(order, includeContact, includeCosts);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static RetailException PriceChanged(PosSaleRequest request, decimal subtotal, decimal couponDiscount)
    {
        var extensions = new Dictionary<string, object?>
        {
            ["code"] = "PRICE_CHANGED",
            ["expectedSubtotal"] = request.ExpectedSubtotal ?? subtotal,
            ["actualSubtotal"] = subtotal
        };
        if (request.ExpectedCouponDiscount is decimal expectedCouponDiscount)
        {
            extensions["expectedCouponDiscount"] = expectedCouponDiscount;
            extensions["actualCouponDiscount"] = couponDiscount;
        }
        return new RetailException(409, "Order prices have changed since your last review. Please review the updated total and confirm again.",
            extensions: extensions);
    }

    /// <summary>
    /// "عميل قديم": past buyers matching part of a phone or a name (<see cref="PosCustomerQuery"/>), one per phone number with the
    /// latest details used with it, the most recent buyer first.
    /// </summary>
    public async Task<IReadOnlyList<PosCustomerView>> SearchCustomersAsync(string? search, bool includeContact = true, CancellationToken cancellationToken = default)
    {
        var query = PosCustomerQuery.Parse(search);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var customersOnly = db.Orders.AsNoTracking().Where(order => order.PosSupplierPersonId == null);
        var matching = query.PhoneDigits is string digits
            ? customersOnly.Where(order => order.PhoneNumber.Contains(digits))
            : customersOnly.Where(order => EF.Functions.ILike(order.CustomerName, query.NamePattern!, LikePattern.Escape));
        var phones = await matching.GroupBy(order => order.PhoneNumber)
            .Select(group => new { Phone = group.Key, Last = group.Max(order => order.CreatedAtUtc) })
            .OrderByDescending(group => group.Last).Take(PosCustomerQuery.MaxResults).Select(group => group.Phone)
            .ToListAsync(cancellationToken);
        var orders = await customersOnly.Where(order => phones.Contains(order.PhoneNumber))
            .OrderByDescending(order => order.CreatedAtUtc).ToListAsync(cancellationToken);
        var customers = new List<PosCustomerView>();
        foreach (var group in orders.GroupBy(order => order.PhoneNumber))
        {
            var latest = group.First();
            customers.Add(new PosCustomerView(
                latest.CustomerName,
                includeContact ? latest.PhoneNumber : WarrantyRules.MaskPhone(latest.PhoneNumber),
                latest.PhoneHasWhatsApp,
                includeContact ? latest.CustomerEmail : null,
                includeContact ? OrderMapping.AddressOf(latest) : null,
                group.Count(),
                await BlacklistService.MatchesAsync(db, latest, cancellationToken)));
        }
        return customers;
    }

    private static ShippingRate ShippingOf(PosSaleRequest request, string fulfillment, PosPolicy policy)
    {
        if (fulfillment != OrderFulfillment.Delivery) return new ShippingRate(0m, null);
        if (request.DeliveryFee is decimal typed && (typed < 0m || decimal.Round(typed, 2) != typed))
            throw new RetailException(400, "The shipping fee must be zero or more.");
        var governorate = request.Address?.Governorate?.Trim().ToUpperInvariant();
        var rate = EgyptGovernorates.IsKnown(governorate) ? policy.ShippingFor(governorate!) : new ShippingRate(0m, null);
        return request.DeliveryFee is decimal fee ? rate with { Fee = fee } : rate;
    }

    private static async Task<PricedLinesResult> PriceAsync(RetailDbContext db, PosSaleRequest request, PosPolicy policy, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var priced = await OrderDrafting.PriceLinesWithUnitsAsync(db, request.Items, OrderChannel.Store, null, cancellationToken, now,
            offerForStockItem: policy.OfferForStockItem, offerForAssembly: policy.OfferForAssembly);
        OrderDrafting.ApplyOrderDiscount(priced.Items, request.Discount);
        return priced;
    }

    /// <summary>Estimated share of each financing partner over the financed units of the sale (real shares post when the order completes).</summary>
    private static async Task<IReadOnlyList<PartnerSharePreview>> PartnerSharesAsync(RetailDbContext db,
        List<(Guid PartnerId, decimal? Percent, decimal Profit, decimal PromotionalLoss)> financed, CancellationToken cancellationToken)
    {
        if (financed.Count == 0) return [];
        var ids = financed.Select(item => item.PartnerId).Distinct().ToList();
        var partners = await db.Partners.AsNoTracking().Where(partner => ids.Contains(partner.Id)).ToDictionaryAsync(partner => partner.Id, cancellationToken);
        return financed.GroupBy(item => item.PartnerId).Select(group =>
        {
            var partner = partners[group.Key];
            return new PartnerSharePreview(partner.Id, partner.Name, group.Sum(item =>
                PartnerRules.ShareForSale(item.Profit, PartnerRules.EffectivePercent(item.Percent, partner.DefaultPercent), partner.LossSharingEnabled, item.PromotionalLoss)));
        }).OrderBy(share => share.PartnerName).ToList();
    }

    private static async Task<IReadOnlyList<PosReturningPart>> ReturningPartsAsync(RetailDbContext db, List<OrderItem> items,
        CancellationToken cancellationToken)
    {
        var split = items.Where(item => item.AssemblyId is not null && item.UnitId is not null).ToList();
        if (split.Count == 0) return [];
        var buildIds = split.Select(item => item.AssemblyId!.Value).Distinct().ToList();
        var sold = split.Select(item => item.UnitId!.Value).ToList();
        return await db.AssemblyUnits.AsNoTracking()
            .Where(link => buildIds.Contains(link.AssemblyId) && !sold.Contains(link.UnitId))
            .OrderBy(link => link.UnitId)
            .Select(link => new PosReturningPart(link.UnitId, link.Unit.Name, link.Unit.StockItem.Code)).ToListAsync(cancellationToken);
    }
}
