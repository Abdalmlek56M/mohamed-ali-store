using HardwareStore.Modules.Storefront;
using Xunit;

namespace HardwareStore.Api.Tests;

public sealed class FavouriteRulesTests
{
    [Theory]
    [InlineData("ma-12", "MA-0012")]
    [InlineData("RX0012", "MA-0012")]
    [InlineData(" ma 142 ", "MA-0142")]
    [InlineData("MA-12345", "MA-12345")]
    [InlineData("bld-7", "BLD-07")]
    [InlineData(" BLD 12 ", "BLD-12")]
    public void A_typed_code_is_normalized(string text, string expected) => Assert.Equal(expected, FavouriteRules.Code(text));

    [Theory]
    [InlineData("PO-0001")]
    [InlineData("BLD-0")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    [InlineData("MA-0")]
    public void Anything_that_is_not_an_item_or_build_code_is_a_400(string? text) =>
        Assert.Equal(400, Assert.Throws<StorefrontException>(() => FavouriteRules.Code(text)).StatusCode);

    [Fact]
    public void New_codes_drop_invalid_duplicate_and_already_saved_codes()
    {
        var codes = FavouriteRules.NewCodes(["ma-1", "MA0001", "bld-1", "PO-0001", null, "", "MA-2", "ma 3", "MA-0002", "BLD-01"], ["MA-0003"]);

        Assert.Equal(["MA-0001", "BLD-01", "MA-0002"], codes);
    }

    [Fact]
    public void New_codes_stop_when_the_list_is_full()
    {
        var saved = Enumerable.Range(1, FavouriteRules.Max - 2).Select(number => $"MA-{number:0000}").ToList();

        var codes = FavouriteRules.NewCodes(["MA-9001", "MA-9002", "MA-9003"], saved);

        Assert.Equal(["MA-9001", "MA-9002"], codes);
        Assert.Empty(FavouriteRules.NewCodes(["MA-9001"], [.. saved, "MA-9001", "MA-9002"]));
    }
}
