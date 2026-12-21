using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase07PosTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly DateTimeOffset SaleTime = new(2026, 12, 20, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Competing_drafts_only_confirm_when_the_claimed_unit_meets_the_frozen_price()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(new MutableTimeProvider(SaleTime));
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 FIFO", "New", 2, 70m, 100m));
        await using var db = database.CreateRetailContext();
        var units = await db.Units.Where(unit => unit.StockItemId == item.Id)
            .OrderBy(unit => unit.ReceivedAtUtc).ThenBy(unit => unit.Id).ToArrayAsync();
        units[1].AcquisitionCost = 99m;
        await db.SaveChangesAsync();

        var request = Sale([StockLine(item.Id, salePrice: 95m)]);
        var first = await retail.PosAsync(request, PosLimited);
        var second = await retail.PosAsync(request, PosLimited);
        Assert.All(new[] { first, second }, order => Assert.Equal(OrderStatus.New, order.Status));

        var results = await Task.WhenAll(new[] { first, second }.Select(async draft =>
            await Record.ExceptionAsync(() => retail.StatusWithoutPaymentAsync(draft, OrderStatus.Confirmed))));
        Assert.Single(results, result => result is null);
        var error = Assert.IsType<RetailException>(Assert.Single(results.OfType<Exception>()));
        Assert.Equal(409, error.StatusCode);
        Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", error.Extensions!["code"]);
        Assert.Equal(new[] { "code", "orderId", "orderItemIds" }, error.Extensions.Keys.Order().ToArray());

        var loserId = Assert.IsType<Guid>(error.Extensions["orderId"]);
        var loser = loserId == first.Id ? first : second;
        db.ChangeTracker.Clear();
        var saved = await db.Orders.Include(order => order.Items).ThenInclude(line => line.Components)
            .Include(order => order.Events).SingleAsync(order => order.Id == loserId);
        Assert.Equal(OrderStatus.New, saved.Status);
        Assert.Equal(loser.RowVersion, saved.RowVersion);
        Assert.Null(saved.ReservedUntilUtc);
        Assert.Empty(Assert.Single(saved.Items).Components);
        Assert.DoesNotContain(saved.Events, entry => entry.EventType == "Status:Confirmed");

        await db.Units.Where(unit => unit.Id == units[1].Id).ExecuteUpdateAsync(set => set.SetProperty(unit => unit.AcquisitionCost, 90m));
        var confirmed = await retail.StatusWithoutPaymentAsync(loser, OrderStatus.Confirmed);
        Assert.Equal(OrderStatus.Confirmed, confirmed.Status);
        var restored = await retail.StatusWithoutPaymentAsync(confirmed, OrderStatus.Confirmed);
        Assert.Equal(confirmed.RowVersion, restored.RowVersion);
        Assert.Single(restored.Events, entry => entry.EventType == "Status:Confirmed");
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Deferred_below_cost_offer_checks_that_approval_is_still_published(bool published)
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(SaleTime);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 approved offer", "New", 1, 90m, 100m));
        await using var db = database.CreateRetailContext();
        var unitId = await db.Units.Where(unit => unit.StockItemId == item.Id).Select(unit => unit.Id).SingleAsync();
        var offerId = Guid.NewGuid();
        var ends = SaleTime.AddMinutes(5);
        var approvedCosts = new Dictionary<Guid, decimal> { [unitId] = 90m };
        var promotion = new AppliedOfferSnapshot(offerId, "عرض", "Offer", 80m, ends, true, new HashSet<Guid> { unitId }, approvedCosts);
        var policy = PosLimited with { OfferForStockItem = (_, _) => promotion };
        var draft = await retail.PosAsync(Sale([StockLine(item.Id)]), policy);
        Assert.Equal(80m, draft.Subtotal);
        Assert.Equal(offerId, Assert.Single(draft.Items).OfferId);
        clock.Advance(TimeSpan.FromMinutes(6));

        var approval = new OrderConfirmationOfferScope(offerId, published ? "Published" : "Draft", SaleTime.AddHours(-1), ends, true, ends,
            [new(item.Id, "StockItem", true, 80m, approvedCosts)]);
        Task<OrderView> ConfirmAsync() => retail.OrderStatus.UpdateStatusAsync(draft.Id, new(OrderStatus.Confirmed, null, draft.RowVersion),
            Guid.NewGuid(), Reservation, new InvoicePolicy("INV", null, BusinessZone),
            lookupOfferScopes: (ids, _) =>
            {
                Assert.Equal(offerId, Assert.Single(ids));
                return Task.FromResult<IReadOnlyDictionary<Guid, OrderConfirmationOfferScope>>(new Dictionary<Guid, OrderConfirmationOfferScope> { [offerId] = approval });
            });

        if (published)
        {
            var confirmed = await ConfirmAsync();
            Assert.Equal(OrderStatus.Confirmed, confirmed.Status);
            Assert.Equal(80m, confirmed.Subtotal);
        }
        else
        {
            var error = await Assert.ThrowsAsync<RetailException>(ConfirmAsync);
            Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", error.Extensions!["code"]);
            Assert.Equal(UnitStatus.Available, (await db.Units.SingleAsync(unit => unit.Id == unitId)).Status);
        }
    }

    [Fact]
    public async Task Coupon_lost_after_preview_requires_confirmation_and_preserves_the_key()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(SaleTime);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 expiring coupon", "New", 1, 50m, 100m));
        await retail.Coupons.CreateAsync(new("EXPIRES20", "POS test", CouponDiscountKind.Amount, 20m, EndsAtUtc: SaleTime.AddMinutes(1)));
        var request = Sale([StockLine(item.Id)], confirm: true, payments: [new(OrderPaymentMethod.Cash, 80m)]) with
        {
            CouponCode = "EXPIRES20",
            IdempotencyKey = Guid.NewGuid().ToString()
        };
        var preview = await retail.Pos.PreviewAsync(request, PosLimited, false);
        Assert.Equal(80m, preview.Subtotal);
        clock.Advance(TimeSpan.FromMinutes(2));
        request = request with { ExpectedSubtotal = preview.Subtotal, ExpectedCouponDiscount = 20m };
        var cashier = Guid.NewGuid();
        var error = await Assert.ThrowsAsync<RetailException>(() => retail.Pos.SellAsync(request, PosLimited, cashier));
        Assert.Equal(409, error.StatusCode);
        Assert.Equal("PRICE_CHANGED", error.Extensions!["code"]);
        Assert.Equal(100m, error.Extensions["actualSubtotal"]);
        Assert.Equal(0m, error.Extensions["actualCouponDiscount"]);

        await using var db = database.CreateRetailContext();
        Assert.Empty(await db.Orders.ToListAsync());
        Assert.Empty(await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Sale).ToListAsync());
        var order = await retail.Pos.SellAsync(request with { CouponCode = null, ExpectedSubtotal = 100m, ExpectedCouponDiscount = 0m }, PosLimited, cashier);
        Assert.Equal(OrderStatus.Confirmed, order.Status);
        Assert.Equal(80m, order.PaidAmount);
    }

    [Fact]
    public async Task Override_cannot_confirm_a_below_cost_draft_or_change_its_payments_but_still_allows_immediate_sale()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(new MutableTimeProvider(SaleTime));
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 owner override", "New", 2, 90m, 100m));
        var request = Sale([StockLine(item.Id, salePrice: 80m)], payments: [new(OrderPaymentMethod.Cash, 80m)]);
        var owner = Guid.NewGuid();
        var draft = await retail.Pos.SellAsync(request, PosUnlimited, owner);
        var error = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(draft.Id,
            new(OrderStatus.Confirmed, null, draft.RowVersion), owner, Reservation, new InvoicePolicy("INV", null, BusinessZone)));
        Assert.Equal(409, error.StatusCode);
        Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", error.Extensions!["code"]);
        Assert.Contains("Settle any collected payments before cancelling it", error.Message, StringComparison.Ordinal);
        Assert.Contains("create a new sale at the correct price", error.Message, StringComparison.Ordinal);

        await using var db = database.CreateRetailContext();
        var persisted = await db.Orders.AsNoTracking().Include(order => order.Payments).SingleAsync(order => order.Id == draft.Id);
        Assert.Equal((OrderStatus.New, 80m, 0m), (persisted.Status, persisted.PaidAmount, persisted.RefundedAmount));
        Assert.Single(persisted.Payments);
        Assert.Single(await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Sale).ToListAsync());
        Assert.Equal(2, await db.Units.CountAsync(unit => unit.StockItemId == item.Id && unit.Status == UnitStatus.Available));

        var immediate = await retail.Pos.SellAsync(request with { Confirm = true }, PosUnlimited, owner);
        Assert.Equal(OrderStatus.Confirmed, immediate.Status);
        Assert.Equal(80m, immediate.Subtotal);
    }

    [Fact]
    public async Task Invalid_second_tender_rolls_back_checkout_and_lets_staff_retry_with_a_matched_account()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(new MutableTimeProvider(SaleTime));
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 tender rollback", "New", 1, 50m, 100m));
        await using var db = database.CreateRetailContext();
        var cashAccount = await db.MoneyAccounts.Where(account => account.Kind == MoneyAccountKind.Cash)
            .Select(account => account.Id).FirstAsync();
        var cashier = Guid.NewGuid();
        var request = Sale([StockLine(item.Id)], confirm: true,
            payments: [new(OrderPaymentMethod.Cash, 45m, cashAccount), new(OrderPaymentMethod.InstaPay, 55m, cashAccount)]) with
        {
            IdempotencyKey = Guid.NewGuid().ToString()
        };

        Assert.Equal(400, await StatusCodeAsync(() => retail.Pos.SellAsync(request, PosLimited, cashier)));
        Assert.Empty(await db.Orders.ToListAsync());
        Assert.Empty(await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Sale).ToListAsync());
        Assert.Equal(UnitStatus.Available, await db.Units.Where(unit => unit.StockItemId == item.Id).Select(unit => unit.Status).SingleAsync());

        var corrected = request with { Payments = [new(OrderPaymentMethod.Cash, 45m, cashAccount), new(OrderPaymentMethod.InstaPay, 55m)] };
        var sale = await retail.Pos.SellAsync(corrected, PosLimited, cashier);
        Assert.Equal(100m, sale.PaidAmount);
        Assert.Equal(2, sale.Payments.Count);
    }

    [Fact]
    public async Task Replay_keeps_the_original_supplier_and_rejects_changed_supplier_selection()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(new MutableTimeProvider(SaleTime));
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 vendor replay", "New", 2, 50m, 100m));
        var sellerId = Guid.NewGuid();
        var cashier = Guid.NewGuid();
        var buyer = new PosSupplierBuyer(sellerId, Guid.NewGuid(), null, "Original supplier", "01000000000");
        var request = Sale([StockLine(item.Id)], confirm: true, payments: [new(OrderPaymentMethod.Cash, 100m)]) with
        {
            SupplierId = sellerId,
            SupplierRowVersion = 1,
            IdempotencyKey = Guid.NewGuid().ToString()
        };
        var order = await retail.Pos.SellAsync(request, PosLimited, cashier, resolveSupplier: (_, _, _) => Task.FromResult(buyer));

        Task<PosSupplierBuyer> SupplierChanged(Guid _, long __, CancellationToken ___) => throw new InvalidOperationException("Replaying a sale must use the original buyer.");
        var replay = await retail.Pos.SellAsync(request, PosLimited, cashier, resolveSupplier: SupplierChanged);
        Assert.Equal(order.Id, replay.Id);
        Assert.Equal(buyer.Name, replay.CustomerName);
        var conflict = await Assert.ThrowsAsync<RetailException>(() => retail.Pos.SellAsync(request with { SupplierRowVersion = 2 },
            PosLimited, cashier, resolveSupplier: SupplierChanged));
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", conflict.Extensions!["code"]);
        await using var db = database.CreateRetailContext();
        Assert.Single(await db.Orders.ToListAsync());
        Assert.Single(await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Sale).ToListAsync());
    }

    [Fact]
    public async Task Concurrent_HTTP_retries_with_the_same_key_record_a_single_split_payment_and_coupon_use()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Phase 07 split payment", "New", 1, 50m, 100m));
        await retail.Coupons.CreateAsync(new("SPLIT10", "POS test", CouponDiscountKind.Amount, 10m, MaxUses: 1));
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        const string email = "phase07-pos-cashier@example.test";
        const string otherEmail = "phase07-pos-other@example.test";
        await AdminApiFactory.StaffAsync(database, email, "Sales.CreatePOS");
        await AdminApiFactory.StaffAsync(database, otherEmail, "Sales.CreatePOS");
        using var client = await AdminApiFactory.SignedInAsync(factory, email);
        using var otherClient = await AdminApiFactory.SignedInAsync(factory, otherEmail);
        const string endpoint = "/api/v1/admin/retail/pos/sales";
        var key = Guid.NewGuid().ToString();
        var request = Sale([StockLine(item.Id)], confirm: true, payments: [new(OrderPaymentMethod.Cash, 30m), new(OrderPaymentMethod.InstaPay, 60m)]) with
        {
            CouponCode = "SPLIT10",
            ExpectedSubtotal = 90m,
            ExpectedCouponDiscount = 10m,
            IdempotencyKey = key
        };
        var headers = new Dictionary<string, string> { ["Idempotency-Key"] = key };
        using var mismatch = await TestSignIn.PostJsonAsync(client, endpoint, request with { IdempotencyKey = "mismatch" }, headers);
        Assert.Equal(HttpStatusCode.BadRequest, mismatch.StatusCode);

        var responses = await Task.WhenAll(TestSignIn.PostJsonAsync(client, endpoint, request),
            TestSignIn.PostJsonAsync(client, endpoint, request with { IdempotencyKey = null }, headers));
        using var first = responses[0];
        using var second = responses[1];
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var sold = Assert.IsType<OrderView>(await first.Content.ReadFromJsonAsync<OrderView>());
        var replayed = Assert.IsType<OrderView>(await second.Content.ReadFromJsonAsync<OrderView>());
        Assert.Equal(sold.Id, replayed.Id);
        Assert.Equal((OrderPaymentMethod.Split, PaymentStatus.Paid, 90m), (replayed.PaymentMethod, replayed.PaymentStatus, replayed.PaidAmount));
        Assert.Equal(0m, Assert.Single(replayed.Items).NetProfit);
        using var payloadConflict = await TestSignIn.PostJsonAsync(client, endpoint, request with { Confirm = false });
        using var actorConflict = await TestSignIn.PostJsonAsync(otherClient, endpoint, request);
        foreach (var response in new[] { payloadConflict, actorConflict })
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        }

        var onlineReplay = Checkout([StockLine(item.Id)]) with { IdempotencyKey = key };
        var crossChannelConflict = await Assert.ThrowsAsync<RetailException>(() => retail.Orders.CreateOnlineAsync(onlineReplay, Policy()));
        Assert.Equal(409, crossChannelConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", crossChannelConflict.Extensions!["code"]);

        await using var db = database.CreateRetailContext();
        Assert.Single(await db.Orders.Where(order => order.CouponCode == "SPLIT10").ToListAsync());
        var movements = await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Sale)
            .Join(db.MoneyAccounts, movement => movement.AccountId, account => account.Id, (movement, account) => new { account.Kind, movement.Amount })
            .OrderBy(entry => entry.Amount).ToListAsync();
        Assert.Collection(movements,
            entry => Assert.Equal((MoneyAccountKind.Cash, 30m), (entry.Kind, entry.Amount)),
            entry => Assert.Equal((MoneyAccountKind.InstaPay, 60m), (entry.Kind, entry.Amount)));
    }
}
