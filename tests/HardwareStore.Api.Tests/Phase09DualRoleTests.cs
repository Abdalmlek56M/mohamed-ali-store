using System.Net;
using System.Net.Http.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase09DualRoleTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string Purchasing = "/api/v1/admin/purchasing";
    private const string Retail = "/api/v1/admin/retail";

    [Fact]
    public async Task Linked_supplier_purchase_balance_and_credit_stay_separate_from_pos_sale_and_customer_refund()
    {
        const string phone = "01060000909";
        const string staffEmail = "p09-dual-role-staff@example.test";
        const decimal opening = 1_000m;
        const decimal credit = 100m;
        const decimal owed = 200m;
        const decimal salePrice = 350m;
        var database = await fixture.CreateDatabaseAsync();
        var cash = await database.CreateRetailServices().FundAsync(opening);
        var accountId = await CustomerAdminTests.CustomerAsync(database, "p09-dual-role-customer", phone);
        await using var identity = database.CreateIdentityContext();
        var personId = await identity.UserAccounts.Where(account => account.Id == accountId)
            .Select(account => account.Person.Id).SingleAsync();
        await AdminApiFactory.StaffAsync(database, staffEmail,
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods", "Purchasing.PostBill",
            "Customers.View", "Inventory.ViewCosts", "Sales.CreatePOS", "Sales.SelectPosSupplier", "Sales.ViewCustomerContact",
            "Sales.FulfillStorePickup", "Sales.CompleteOrder", "Sales.ViewOrders", "Sales.ProcessReturn",
            "Finance.Disburse", "Finance.ViewVaults", "Finance.ViewReports");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var staff = await AdminApiFactory.SignedInAsync(factory, staffEmail);

        var seller = await ReadAsync<SellerView>(await TestSignIn.PostJsonAsync(staff, $"{Purchasing}/sellers",
            new SellerRequest(SellerKind.Person, "Dual Role Supplier", phone, null, null, null, null, null)), HttpStatusCode.Created);
        var sellerPath = $"{Purchasing}/sellers/{seller.Id}";
        var link = await ReadAsync<SellerPersonLinkResult>(await TestSignIn.PostJsonAsync(staff, $"{sellerPath}/link-person",
            new SellerLinkPersonRequest(PersonId: personId, RowVersion: seller.RowVersion)));
        Assert.Equal(personId, link.Seller.PersonId);

        var paid = await ReceiveAsync("Dual role returned stock", credit, credit);
        var paidStock = Assert.Single(paid.Items.Items);
        var supplierUnit = Assert.Single(paidStock.Units);
        await AssertVaultAsync(opening - credit, 1);
        var supplierReturn = await ReadAsync<SupplierReturnView>(await TestSignIn.PostJsonAsync(staff, $"{Retail}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, paid.Purchase.Id, supplierUnit.Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, credit, null, "Supplier credit note", null)));
        Assert.Equal((seller.Id, paid.Purchase.Id, supplierUnit.Id, credit),
            (supplierReturn.SellerId, supplierReturn.PurchaseId, supplierReturn.UnitId, supplierReturn.RefundAmount));
        await AssertVaultAsync(opening - credit, 1);

        var unpaid = await ReceiveAsync("Dual role sale stock", owed, 0m);
        var stock = Assert.Single(unpaid.Items.Items);
        Assert.Equal((owed, 0m), (unpaid.Purchase.Remaining, unpaid.Purchase.CreditAppliedAmount));
        await AssertSupplierAsync();
        await AssertVaultAsync(opening - credit, 1);
        var beforeSale = await CustomerAsync();
        Assert.Empty(beforeSale.Orders);
        Assert.Equal((0, 0m), (beforeSale.Stats.OrderCount, beforeSale.Stats.TotalSpent));
        await AssertReportAsync(0, 0, 0m, 0m, 0m, 0m);

        var selection = Assert.Single((await ReadAsync<PagedResult<PosSupplierView>>(
            await staff.GetAsync($"{Retail}/pos/suppliers?search={phone}"))).Items);
        Assert.Equal(seller.Id, selection.Id);
        var sale = Sale([StockLine(stock.Id, salePrice: salePrice)], confirm: true,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, salePrice, cash.Id)]) with
        {
            SupplierId = seller.Id,
            SupplierRowVersion = selection.RowVersion,
            IdempotencyKey = "p09-dual-role-sale"
        };
        var order = await ReadAsync<OrderView>(await TestSignIn.PostJsonAsync(staff, $"{Retail}/pos/sales", sale));
        var orderPath = $"{Retail}/orders/{order.Id}";
        Assert.Equal((accountId, salePrice, salePrice, 0m), (order.UserAccountId, order.Total, order.PaidAmount, order.Remaining));
        foreach (var status in new[] { OrderStatus.Preparing, OrderStatus.Delivered })
            order = await ReadAsync<OrderView>(await TestSignIn.PostJsonAsync(staff, $"{orderPath}/status", new { status, order.RowVersion }));
        order = await ReadAsync<OrderView>(await TestSignIn.PostJsonAsync(staff, $"{orderPath}/complete",
            new CompleteOrderRequest(order.RowVersion, null)));
        await using (var retailDb = database.CreateRetailContext())
        {
            var saved = await retailDb.Orders.SingleAsync(entry => entry.Id == order.Id);
            Assert.Equal((seller.Id, personId, accountId), (saved.PosSupplierId, saved.PosSupplierPersonId, saved.UserAccountId));
        }

        await AssertCustomerAsync(order.Id, salePrice);
        await AssertSupplierAsync();
        await AssertVaultAsync(opening - credit + salePrice, 2);
        await AssertReportAsync(1, 0, salePrice, 0m, owed, salePrice - owed);

        var line = Assert.Single(order.Items);
        var soldUnitId = Assert.Single(line.Components).UnitId;
        Assert.Equal(Assert.Single(stock.Units).Id, soldUnitId);
        var pending = await ReadAsync<ReturnView>(await TestSignIn.PostJsonAsync(staff, $"{Retail}/returns",
            new ReturnCreateRequest(order.Id, line.Id, soldUnitId, salePrice, "Customer return")));
        Assert.Equal(ReturnStatus.PendingInspection, pending.Status);
        await AssertCustomerAsync(order.Id, salePrice);
        await AssertSupplierAsync();
        await AssertVaultAsync(opening - credit + salePrice, 2);
        await AssertReportAsync(1, 0, salePrice, 0m, owed, salePrice - owed);

        var stepUp = await AdminApiFactory.StepUpAsync(staff, factory, staffEmail);
        var inspected = await ReadAsync<ReturnView>(await TestSignIn.PostJsonAsync(staff, $"{Retail}/returns/{pending.Id}/inspect",
            new ReturnInspectRequest("New", null, pending.RowVersion, cash.Id), stepUp));
        Assert.Equal((ReturnStatus.Inspected, order.Id, soldUnitId, salePrice),
            (inspected.Status, inspected.OrderId, inspected.UnitId, inspected.RefundAmount));
        var refunded = (await ReadAsync<AdminOrderDetailView>(await staff.GetAsync(orderPath))).Order;
        Assert.Equal((OrderStatus.Completed, PaymentStatus.Refunded, salePrice, salePrice),
            (refunded.Status, refunded.PaymentStatus, refunded.PaidAmount, refunded.RefundedAmount));
        await AssertCustomerAsync(order.Id, 0m);
        await AssertSupplierAsync();
        var entries = await AssertVaultAsync(opening - credit, 3);
        var purchasePayment = Assert.Single(entries, entry => entry.Source == MoneySource.Purchase);
        Assert.Equal((paid.Batch!.Id, paid.Purchase.Code, -credit), (purchasePayment.SourceId, purchasePayment.Reference, purchasePayment.Amount));
        var salePayment = Assert.Single(entries, entry => entry.Source == MoneySource.Sale);
        Assert.Equal((order.Reference, salePrice), (salePayment.Reference, salePayment.Amount));
        var refundPayment = Assert.Single(entries, entry => entry.Source == MoneySource.Refund);
        Assert.Equal((pending.Id, order.Reference, -salePrice), (refundPayment.SourceId, refundPayment.Reference, refundPayment.Amount));
        await AssertReportAsync(1, 1, salePrice, salePrice, 0m, 0m);

        async Task<PurchaseReceived> ReceiveAsync(string model, decimal cost, decimal paidAmount)
        {
            var purchase = await ReadAsync<PurchaseView>(await TestSignIn.PostJsonAsync(staff, $"{Purchasing}/purchases",
                new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, null, SellerPaymentMethod.Cash,
                    paidAmount, 0m, null, [new PurchaseLineRequest(model, "New", 1, cost, salePrice, SerialNumber: model)],
                    MoneyAccountId: paidAmount > 0m ? cash.Id : null)), HttpStatusCode.Created);
            return await ReadAsync<PurchaseReceived>(await TestSignIn.PostJsonAsync(staff, $"{Purchasing}/purchases/{purchase.Id}/receive",
                new PurchaseReceiveRequest(purchase.RowVersion, purchase.Id.ToString("N"))));
        }

        async Task AssertSupplierAsync()
        {
            var profile = await ReadAsync<SellerProfileView>(await staff.GetAsync($"{sellerPath}/profile"));
            Assert.Equal(personId, profile.Seller.PersonId);
            Assert.Equal((2, credit + owed, credit, owed, credit, 0m),
                (profile.PurchaseCount, profile.TotalPurchased, profile.TotalPaid, profile.TotalOwed, profile.AvailableCredit, profile.UsedCredit));
            Assert.Equal(2, profile.Purchases.Count);
            Assert.Equal(0m, Assert.Single(profile.Purchases, purchase => purchase.Id == paid.Purchase.Id).Remaining);
            Assert.Equal(owed, Assert.Single(profile.Purchases, purchase => purchase.Id == unpaid.Purchase.Id).Remaining);
            var returns = Assert.IsType<SupplierReturnTotalsView>(profile.ReturnTotals);
            Assert.Equal((1, credit, 1, credit, 0, 0), (returns.TotalCount, returns.TotalAmount,
                returns.CreditNoteCount, returns.CreditNoteTotal, returns.RefundToAccountCount, returns.DeductFromOwedCount));

            var ledger = await ReadAsync<SupplierCreditLedgerView>(await staff.GetAsync($"{sellerPath}/credits"));
            Assert.Equal((seller.Id, credit, credit, 0m, 0m),
                (ledger.SellerId, ledger.AvailableCredit, ledger.IssuedTotal, ledger.UsedTotal, ledger.ReversedTotal));
            var issuance = Assert.Single(ledger.Entries);
            Assert.Equal((SupplierCreditEntryType.Issued, credit, supplierReturn.Id),
                (issuance.EntryType, issuance.Amount, issuance.SourceSupplierReturnId));
        }

        async Task<CustomerSalesView> CustomerAsync() =>
            (await ReadAsync<CustomerProfile>(await staff.GetAsync($"/api/v1/admin/customers/{accountId}"))).Sales;

        async Task AssertCustomerAsync(Guid orderId, decimal spent)
        {
            var customer = await CustomerAsync();
            Assert.Equal((1, spent), (customer.Stats.OrderCount, customer.Stats.TotalSpent));
            var row = Assert.Single(customer.Orders);
            Assert.Equal((orderId, salePrice, salePrice, true), (row.Id, row.Total, row.PaidAmount, row.LinkedToAccount));
        }

        async Task<List<MoneyMovementView>> AssertVaultAsync(decimal balance, int movementCount)
        {
            var accounts = await ReadAsync<List<MoneyAccountView>>(await staff.GetAsync($"{Retail}/money/accounts"));
            Assert.Equal(balance, Assert.Single(accounts, account => account.Id == cash.Id).Balance);
            var movements = await ReadAsync<List<MoneyMovementView>>(await staff.GetAsync($"{Retail}/money/accounts/{cash.Id}/movements"));
            Assert.Equal(movementCount, movements.Count);
            Assert.All(movements, movement => Assert.Equal(cash.Id, movement.AccountId));
            Assert.Equal(balance, opening + movements.Sum(movement => movement.Amount));
            return movements;
        }

        async Task AssertReportAsync(int orders, int returns, decimal gross, decimal refunds, decimal costs, decimal net)
        {
            var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(TimeProvider.System.GetUtcNow(), BusinessZone).DateTime);
            var report = await ReadAsync<BusinessReportView>(await staff.GetAsync(
                $"{Retail}/reports/business?from={day.AddDays(-1):yyyy-MM-dd}&to={day.AddDays(1):yyyy-MM-dd}"));
            Assert.Equal((orders, returns, gross, refunds, costs, net),
                (report.CompletedOrders, report.Returns, report.GrossSales, report.Refunds, report.CostOfGoods, report.StoreNetResult));
        }
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using (response)
        {
            Assert.True(response.StatusCode == expected, response.StatusCode == expected ? null
                : $"{response.RequestMessage?.RequestUri} expected {expected} and returned {response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
            return Assert.IsType<T>(await response.Content.ReadFromJsonAsync<T>());
        }
    }
}
