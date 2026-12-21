using HardwareStore.Modules.Retail;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase09VaultTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Simultaneous_delete_and_deactivation_leave_a_live_account()
    {
        var retail = (await fixture.CreateDatabaseAsync()).CreateRetailServices();
        var first = await retail.AccountAsync();
        var second = await retail.Money.CreateAsync(new("Alternate", MoneyAccountKind.Cash, 0m));
        var results = await Task.WhenAll(TryAsync(() => retail.Money.DeleteAsync(second.Id)),
            TryAsync(() => retail.Money.UpdateAsync(first.Id, new(first.Name, first.Kind, 0m,
                IsActive: false, RowVersion: first.RowVersion))));
        Assert.Equal([200, 409], results.Order().ToArray());
        Assert.Single(await retail.Money.ListAsync(), a => a.Kind == MoneyAccountKind.Cash && a.IsActive);
    }

    [Fact]
    public async Task Opposing_transfers_and_retries_keep_exactly_two_balanced_legs_per_operation()
    {
        var retail = (await fixture.CreateDatabaseAsync()).CreateRetailServices();
        var a = await retail.FundAsync(100m);
        var b = await retail.FundAsync(100m, MoneyAccountKind.Wallet);
        var actor = Guid.NewGuid();
        var outgoing = new MoneyTransferRequest(a.Id, b.Id, 19.90m, OperationId: Guid.NewGuid());
        var incoming = new MoneyTransferRequest(b.Id, a.Id, 10.23m, OperationId: Guid.NewGuid());
        Task Send(MoneyTransferRequest body) => retail.Money.TransferAsync(body, actor);
        await Task.WhenAll(Send(outgoing), Send(incoming), Send(outgoing), Send(incoming));
        Assert.Equal(409, await TryAsync(() => Send(outgoing with { Amount = 4m })));
        Assert.Equal(400, await TryAsync(() => Send(incoming with { OperationId = Guid.NewGuid(), Amount = 0.019m })));
        Assert.Equal(90.33m, await retail.BalanceAsync());
        Assert.Equal(109.67m, await retail.BalanceAsync(MoneyAccountKind.Wallet));
        var legs = (await retail.Money.ListMovementsAsync(a.Id, null, null))
            .Concat(await retail.Money.ListMovementsAsync(b.Id, null, null)).ToList();
        Assert.Equal(4, legs.Count);
        Assert.All(legs.GroupBy(m => m.SourceId), group => Assert.Equal((2, 0m), (group.Count(), group.Sum(m => m.Amount))));
    }

    [Fact]
    public async Task Concurrent_first_whole_shop_partners_cannot_promise_more_than_the_profit()
    {
        var retail = (await fixture.CreateDatabaseAsync()).CreateRetailServices();
        Task<int> Create(string name) => TryAsync(() =>
            retail.Partners.CreateAsync(new PartnerRequest(name, null, null, 60m, PartnerBasis.WholeShop)));
        var outcomes = await Task.WhenAll(Create("First"), Create("Second"));
        Assert.Equal([200, 400], outcomes.Order().ToArray());
        Assert.Single(await retail.Partners.ListAsync());
    }

    private static async Task<int> TryAsync(Func<Task> action)
    {
        try { await action(); return 200; }
        catch (RetailException ex) { return ex.StatusCode; }
    }
}
