using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase07PartnerLossTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();

    [Theory]
    [InlineData(0)]
    [InlineData(10)]
    [InlineData(30)]
    public async Task Reversal_only_credits_the_previously_offset_loss_and_preserves_historical_settlements(int applied)
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 11, 2, 12, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var partner = await retail.CreateAsync("Partner with recorded loss", 50m, lossSharing: true);
        var other = await retail.CreateAsync("Partner on another unit", 50m, lossSharing: true);
        var returnedStock = await retail.ReceiveItemAsync(new ReceiptLine("Returned daily loss", "Used", 1, 100m, 40m, PartnerId: partner.Id));
        var unrelated = await retail.ReceiveItemAsync(new ReceiptLine("Other loss", "Used", 1, 100m, 80m, PartnerId: other.Id));
        var confirmedSale = await retail.Pos.SellAsync(
            Sale([StockLine(returnedStock.Id, salePrice: 40m), StockLine(unrelated.Id, salePrice: 80m)], confirm: true,
                payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 120m, null)]), PosUnlimited, Actor);
        var deliveredSale = await retail.StatusesAsync(confirmedSale, OrderStatus.Preparing, OrderStatus.Delivered);
        var sale = await retail.OrderStatus.CompleteOrderAsync(deliveredSale.Id, new CompleteOrderRequest(deliveredSale.RowVersion, null), Actor);
        var returnedLine = sale.Items.Single(line => line.StockItemId == returnedStock.Id);
        var unitId = Assert.Single(returnedLine.Components).UnitId;

        // Record an actual payout before the return. The historical settlement and movement must survive the review.
        var profitable = await retail.ReceiveItemAsync(new ReceiptLine("Partner profit", "Used", 1, 100m, 200m, PartnerId: partner.Id));
        if (applied == 0)
        {
            // A previously issued payout to the other partner keeps this partner's loss unoffset.
            var otherProfit = await retail.ReceiveItemAsync(new ReceiptLine("Other partner profit", "Used", 1, 100m, 200m, PartnerId: other.Id));
            await retail.CompletedSaleAsync(RetailMoney.PaidSale(otherProfit, 200m));
        }
        else
        {
            var profitPrice = applied == 30 ? 180m : 100m + applied * 2m;
            await retail.CompletedSaleAsync(RetailMoney.PaidSale(profitable, profitPrice));
        }
        var payoutPartner = applied == 0 ? other.Id : partner.Id;
        var oldPayout = applied is 0 or 30
            ? await retail.PartnerLedger.PayoutAsync(payoutPartner, new PartnerPayoutRequest(10m, "Cash", "Before return", null), Actor)
            : null;
        var oldBalance = await retail.BalanceAsync();
        var loss = Assert.Single(await retail.PartnerLedger.ListAdjustmentsAsync(partner.Id));
        var unaffected = Assert.Single(await retail.PartnerLedger.ListAdjustmentsAsync(other.Id));
        Assert.Equal((-30m, -(decimal)applied), (loss.Amount, loss.AppliedAmount));

        clock.Advance(TimeSpan.FromDays(1));
        var opened = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(sale.Id, returnedLine.Id, unitId, 0m, "Returned"), Actor);
        var inspect = new ReturnInspectRequest("Used", null, opened.RowVersion);
        var results = await Task.WhenAll(InspectAsync(), InspectAsync());
        Assert.Equal([200, 409], results.Order());

        var reversed = Assert.Single(await retail.PartnerLedger.ListAdjustmentsAsync(partner.Id));
        Assert.Equal(loss.Id, reversed.Id);
        Assert.Equal(loss.CreatedAtUtc, reversed.CreatedAtUtc);
        Assert.Equal(loss.Reason, reversed.Reason);
        Assert.Equal((loss.Amount, loss.AppliedAmount, 0m), (reversed.Amount, reversed.AppliedAmount, reversed.RemainingAmount));
        Assert.Equal(AdjustmentStatus.Reversed, reversed.Status);
        Assert.Equal(opened.Id, reversed.OrderReturnId);
        Assert.Equal(unaffected, Assert.Single(await retail.PartnerLedger.ListAdjustmentsAsync(other.Id)));

        await using var db = database.CreateRetailContext();
        var earnings = await db.PartnerEarnings.AsNoTracking().Where(item => item.PartnerId == partner.Id && item.OrderId == sale.Id)
            .ToListAsync();
        var original = Assert.Single(earnings, item => item.OrderItemId == returnedLine.Id);
        Assert.Equal(-30m, original.Amount);
        Assert.Equal(EarningStatus.Reversed, original.Status);
        if (applied == 0) Assert.Single(earnings);
        else
        {
            var credit = Assert.Single(earnings, item => item.OrderItemId == null);
            Assert.Equal(unitId, credit.UnitId);
            Assert.Equal((decimal)applied, credit.Amount);
            Assert.Equal(EarningStatus.Outstanding, credit.Status);
        }
        var balance = (await retail.Partners.ListAsync()).Single(item => item.Id == partner.Id);
        Assert.Equal(0m, balance.Recoverable);
        Assert.Equal((decimal)applied, balance.Due);
        Assert.Equal(oldBalance, await retail.BalanceAsync());
        if (oldPayout is not null) Assert.Equal(oldPayout, Assert.Single(await retail.PartnerLedger.ListPayoutsAsync(payoutPartner)));

        var day = new DateOnly(2026, 11, 3);
        var statement = await retail.Statements.GetAsync(partner.Id, day, day);
        Assert.Equal(30m, statement.Lines.Sum(line => line.Amount));
        if (applied > 0)
        {
            var payout = await retail.PartnerLedger.PayoutAsync(partner.Id, new PartnerPayoutRequest(applied, "Cash", "Loss reversal", null), Actor);
            Assert.Equal((decimal)applied, payout.Amount);
            Assert.Equal(oldBalance - applied, await retail.BalanceAsync());
            Assert.Equal(0m, (await retail.Partners.ListAsync()).Single(item => item.Id == partner.Id).Due);
        }

        async Task<int> InspectAsync()
        {
            try
            {
                await retail.Returns.InspectReturnAsync(opened.Id, inspect, Actor);
                return 200;
            }
            catch (RetailException exception) { return exception.StatusCode; }
        }
    }
}
