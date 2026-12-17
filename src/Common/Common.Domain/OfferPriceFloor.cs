namespace HardwareStore.Common.Domain;

/// <summary>
/// Business §11: an offer price must never drop below the item's minimum active unit acquisition cost.
/// Shared by Storefront (offer validation and display) and Retail (checkout pricing).
/// </summary>
public static class OfferPriceFloor
{
    public static bool IsBelowCost(decimal offerPrice, decimal? minimumCost) =>
        minimumCost is decimal cost && offerPrice < cost;

    /// <summary>
    /// Returns the effective offer price at display/checkout, never below <paramref name="minimumCost"/>
    /// and only if it remains strictly below <paramref name="shownPrice"/>.
    /// </summary>
    public static decimal? EffectiveOfferPrice(decimal offerPrice, decimal? minimumCost, decimal shownPrice)
    {
        if (offerPrice <= 0m) return null;
        var floored = minimumCost is decimal cost ? Math.Max(offerPrice, cost) : offerPrice;
        return floored > 0m && floored < shownPrice ? decimal.Round(floored, 2) : null;
    }
}
