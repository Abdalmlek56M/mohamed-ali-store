using HardwareStore.Common.Domain;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Retail;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>Pure unit tests for Phase 05 Commercial Decisions Addendum (P05-DEC-01 .. P05-DEC-05).</summary>
public sealed class Phase05AddendumUnitTests
{
    [Fact]
    public void OfferPriceFloor_protects_cost_by_default_allows_explicit_below_cost_and_never_raises_cheaper_tier()
    {
        // Normal (allowBelowCost = false): below cost clamps up to minimumCost (1000), or null when minimumCost >= shownPrice
        Assert.Equal(1000m, OfferPriceFloor.EffectiveOfferPrice(offerPrice: 900m, minimumCost: 1000m, shownPrice: 1200m));
        Assert.Equal(1000m, OfferPriceFloor.EffectiveOfferPrice(offerPrice: 900m, minimumCost: 1000m, shownPrice: 1200m, allowBelowCost: false));
        Assert.Null(OfferPriceFloor.EffectiveOfferPrice(offerPrice: 900m, minimumCost: 1200m, shownPrice: 1200m, allowBelowCost: false));

        // Explicit owner-approved below-cost (allowBelowCost = true): allowed strictly when < shownPrice
        Assert.Equal(900m, OfferPriceFloor.EffectiveOfferPrice(offerPrice: 900m, minimumCost: 1000m, shownPrice: 1200m, allowBelowCost: true));

        // Never raise a cheaper InBuild / WithBoard price (even with below-cost approval)
        Assert.Null(OfferPriceFloor.EffectiveOfferPrice(offerPrice: 900m, minimumCost: 1000m, shownPrice: 900m, allowBelowCost: true));
        Assert.Null(OfferPriceFloor.EffectiveOfferPrice(offerPrice: 950m, minimumCost: 1000m, shownPrice: 900m, allowBelowCost: true));
        Assert.Null(OfferPriceFloor.EffectiveOfferPrice(offerPrice: 0m, minimumCost: 1000m, shownPrice: 1200m, allowBelowCost: true));
    }

    [Fact]
    public void AllocationMath_AllocateEqual_eliminates_percentage_rounding_drift_on_multi_unit_stock_lines()
    {
        // 300 / 3 must be exact [100, 100, 100], never [99.99, 99.99, 100.02]
        Assert.Equal([100m, 100m, 100m], AllocationMath.AllocateEqual(300m, 3));
        Assert.Equal([33.33m, 33.33m, 33.34m], AllocationMath.AllocateEqual(100m, 3));
        Assert.Equal([0.33m, 0.33m, 0.34m], AllocationMath.AllocateEqual(1m, 3));
        Assert.Equal([0m, 0m, 0.01m], AllocationMath.AllocateEqual(0.01m, 3));
        Assert.Equal(100m, AllocationMath.AllocateEqual(100m, 7).Sum());
    }

    [Theory]
    [InlineData("01012345678", "01012345678")]
    [InlineData("+20 101 234 5678", "01012345678")]
    [InlineData("+20 0101 234 5678", "01012345678")]
    [InlineData("+20 (0) 101-234-5678", "01012345678")]
    [InlineData("0020 101 234 5678", "01012345678")]
    [InlineData("0020 0101 234 5678", "01012345678")]
    [InlineData("010-1234-5678", "01012345678")]
    public void OrderRules_TryPhone_normalizes_all_Egyptian_international_variants_to_canonical_local_form(string raw, string expected)
    {
        Assert.Equal(expected, OrderRules.TryPhone(raw));
    }

    [Fact]
    public void OrderRules_EnsureWithBoardPrice_enforces_strict_1_to_1_ratio_with_structured_error_code()
    {
        var boardId = Guid.NewGuid();
        var rule = new BuildPriceRule(new HashSet<Guid>(), new HashSet<Guid> { boardId });

        // Valid cases: 0 units, exact 1:1, excess boards
        OrderRules.EnsureWithBoardPrice(0, 0, rule);
        OrderRules.EnsureWithBoardPrice(1, 1, rule);
        OrderRules.EnsureWithBoardPrice(2, 2, rule);
        OrderRules.EnsureWithBoardPrice(1, 3, rule);

        // Insufficient boards -> 400 WITH_BOARD_CONDITION_LOST
        var ex = Assert.Throws<RetailException>(() => OrderRules.EnsureWithBoardPrice(2, 1, rule));
        Assert.Equal(400, ex.StatusCode);
        Assert.Equal("WITH_BOARD_CONDITION_LOST", ex.Extensions?["code"]);
        Assert.Equal(2, ex.Extensions?["requiredBoards"]);
        Assert.Equal(1, ex.Extensions?["availableBoards"]);

        // Missing rule -> 400 WITH_BOARD_CONDITION_LOST
        var missingRule = Assert.Throws<RetailException>(() => OrderRules.EnsureWithBoardPrice(1, 1, null));
        Assert.Equal(400, missingRule.StatusCode);
        Assert.Equal("WITH_BOARD_CONDITION_LOST", missingRule.Extensions?["code"]);
    }

    [Fact]
    public void PriceLabelResolution_follows_item_then_category_chain_then_store_then_default_with_explicit_revert()
    {
        var store = new PriceTierLabels(AloneAr: "منفرد متجر", AloneEn: "Store Alone", WithBoardAr: "مع بوردة متجر", InBuildEn: "Store Build");
        var rootCat = new PriceTierLabels(AloneAr: "منفرد قسم رئيسي", WithBoardEn: "Root Board");
        var leafCat = new PriceTierLabels(WithBoardAr: "مع بوردة قسم فرعي");
        var item = new PriceTierLabels(AloneAr: "سعر خاص للمنتج");

        // 1. Default when nothing configured
        var def = PriceLabelResolution.Resolve(null, [], null);
        Assert.Null(def.Effective);
        Assert.Null(def.Inherited);
        Assert.Equal(PriceConfigSource.Default, def.Source);

        // 2. Store only
        var fromStore = PriceLabelResolution.Resolve(store, [], null);
        Assert.Equal(PriceConfigSource.Store, fromStore.Source);
        Assert.Equal("منفرد متجر", fromStore.Effective?.AloneAr);
        Assert.Equal("Store Build", fromStore.Effective?.InBuildEn);

        // 3. Category chain overrides store per-field while keeping untouched store fields
        var fromCat = PriceLabelResolution.Resolve(store, [rootCat, leafCat], null);
        Assert.Equal(PriceConfigSource.Category, fromCat.Source);
        Assert.Equal("منفرد قسم رئيسي", fromCat.Effective?.AloneAr);
        Assert.Equal("Store Alone", fromCat.Effective?.AloneEn);
        Assert.Equal("مع بوردة قسم فرعي", fromCat.Effective?.WithBoardAr);
        Assert.Equal("Root Board", fromCat.Effective?.WithBoardEn);
        Assert.Equal("Store Build", fromCat.Effective?.InBuildEn);

        // 4. Item overrides category/store per-field while keeping inherited snapshot intact
        var fromItem = PriceLabelResolution.Resolve(store, [rootCat, leafCat], item);
        Assert.Equal(PriceConfigSource.Item, fromItem.Source);
        Assert.Equal("سعر خاص للمنتج", fromItem.Effective?.AloneAr);
        Assert.Equal("منفرد قسم رئيسي", fromItem.Inherited?.AloneAr);
        Assert.Equal("مع بوردة قسم فرعي", fromItem.Effective?.WithBoardAr);

        // 5. Explicit revert (blank/null) restores Category/Store inheritance
        var reverted = PriceLabelResolution.Resolve(store, [rootCat, leafCat], new PriceTierLabels("   ", null, "", null, null, null));
        Assert.Equal(PriceConfigSource.Category, reverted.Source);
        Assert.Equal("منفرد قسم رئيسي", reverted.Effective?.AloneAr);
    }

    [Fact]
    public void StockItemRules_CleanPriceLabels_validates_length_and_plain_text_and_clears_empty()
    {
        Assert.Null(StockItemRules.CleanPriceLabels(null));
        Assert.Null(StockItemRules.CleanPriceLabels(new PriceTierLabels("   ", "", null, "  ", null, null)));

        var clean = StockItemRules.CleanPriceLabels(new PriceTierLabels("  منفرد  ", " Alone ", null, null, null, null));
        Assert.Equal("منفرد", clean?.AloneAr);
        Assert.Equal("Alone", clean?.AloneEn);

        var tooLong = Assert.Throws<RetailException>(() => StockItemRules.CleanPriceLabels(new PriceTierLabels(new string('a', 61))));
        Assert.Equal(400, tooLong.StatusCode);

        var html = Assert.Throws<RetailException>(() => StockItemRules.CleanPriceLabels(new PriceTierLabels(AloneEn: "<b>Alone</b>")));
        Assert.Equal(400, html.StatusCode);
    }

    [Fact]
    public void CouponRules_defaults_AllowWithOffers_false_and_ApproveBelowCostOffer_is_OwnerOnly()
    {
        var defaultCoupon = CouponRules.Normalize(new CouponInput("SAVE10", "Ad", CouponDiscountKind.Percent, 10m));
        Assert.False(defaultCoupon.AllowWithOffers);

        var stackable = CouponRules.Normalize(new CouponInput("STACK10", "Ad", CouponDiscountKind.Percent, 10m, AllowWithOffers: true));
        Assert.True(stackable.AllowWithOffers);

        Assert.Contains("Sales.ApproveBelowCostOffer", PermissionCatalog.All);
        Assert.Contains("Sales.ApproveBelowCostOffer", PermissionCatalog.OwnerOnly);
    }
}
