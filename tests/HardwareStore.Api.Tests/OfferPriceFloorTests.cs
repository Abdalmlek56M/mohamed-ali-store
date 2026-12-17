using HardwareStore.Common.Domain;
using Xunit;

namespace HardwareStore.Api.Tests;

public sealed class OfferPriceFloorTests
{
    [Theory]
    [InlineData(799.99, 800.0, true)]
    [InlineData(800.0, 800.0, false)]
    [InlineData(850.0, 800.0, false)]
    [InlineData(500.0, null, false)]
    public void Offer_below_minimum_acquisition_cost_is_flagged(double offerPrice, double? minCost, bool expected) =>
        Assert.Equal(expected, OfferPriceFloor.IsBelowCost((decimal)offerPrice, minCost is double c ? (decimal)c : null));

    [Theory]
    [InlineData(850.0, 800.0, 1000.0, 850.0)]
    [InlineData(800.0, 800.0, 1000.0, 800.0)]
    [InlineData(700.0, 850.0, 1000.0, 850.0)]
    [InlineData(700.0, 1000.0, 1000.0, null)]
    [InlineData(700.0, 1100.0, 1000.0, null)]
    [InlineData(1000.0, 800.0, 1000.0, null)]
    [InlineData(0.0, 800.0, 1000.0, null)]
    [InlineData(850.0, null, 1000.0, 850.0)]
    public void Effective_offer_price_never_drops_below_cost_or_exceeds_shown_price(
        double offerPrice, double? minCost, double shownPrice, double? expected)
    {
        var actual = OfferPriceFloor.EffectiveOfferPrice(
            (decimal)offerPrice,
            minCost is double c ? (decimal)c : null,
            (decimal)shownPrice);
        Assert.Equal(expected is double e ? (decimal)e : null, actual);
    }
}
