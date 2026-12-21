using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase07PosSupplierTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string Purchasing = "/api/v1/admin/purchasing/sellers";
    private const string Retail = "/api/v1/admin/retail";
    private const string Pos = Retail + "/pos";

    [Fact]
    public async Task Granted_cashier_can_select_a_linked_supplier_without_a_login_and_stale_selection_is_rejected()
    {
        const string phone = "01060000099";
        const string manager = "p07-supplier-manager@example.test";
        const string permitted = "p07-supplier-permitted@example.test";
        const string cashier = "p07-supplier-cashier@example.test";
        const string noContact = "p07-supplier-no-contact@example.test";
        const string noCreate = "p07-supplier-no-create@example.test";
        var database = await fixture.CreateDatabaseAsync();
        var item = await database.CreateRetailServices().ReceiveItemAsync(new ReceiptLine("Supplier POS stock", "New", 1, 50m, 100m));
        var unrelatedAccountId = await CustomerAdminTests.CustomerAsync(database, "supplier-shared-phone", phone);
        await AdminApiFactory.StaffAsync(database, manager, "Purchasing.ManageSuppliers");
        await AdminApiFactory.StaffAsync(database, permitted, "Sales.CreatePOS", "Sales.ViewCustomerContact", "Sales.SelectPosSupplier");
        await AdminApiFactory.StaffAsync(database, cashier, "Sales.CreatePOS", "Sales.ViewCustomerContact", "Purchasing.View");
        await AdminApiFactory.StaffAsync(database, noContact, "Sales.CreatePOS", "Sales.SelectPosSupplier");
        await AdminApiFactory.StaffAsync(database, noCreate, "Sales.ViewCustomerContact", "Sales.SelectPosSupplier");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var managerClient = await AdminApiFactory.SignedInAsync(factory, manager);
        using var permittedClient = await AdminApiFactory.SignedInAsync(factory, permitted);
        using var cashierClient = await AdminApiFactory.SignedInAsync(factory, cashier);
        using var noContactClient = await AdminApiFactory.SignedInAsync(factory, noContact);
        using var noCreateClient = await AdminApiFactory.SignedInAsync(factory, noCreate);

        using var create = await TestSignIn.PostJsonAsync(managerClient, Purchasing,
            new SellerRequest("Person", "Standalone Supplier", phone, null, null, null, null, "Private purchasing note"));
        create.EnsureSuccessStatusCode();
        var seller = Assert.IsType<SellerView>(await create.Content.ReadFromJsonAsync<SellerView>());
        using var beforeLink = await permittedClient.GetAsync($"{Pos}/suppliers?search={phone}");
        beforeLink.EnsureSuccessStatusCode();
        Assert.Empty((await beforeLink.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("items").EnumerateArray());
        using var link = await TestSignIn.PostJsonAsync(managerClient, $"{Purchasing}/{seller.Id}/link-person",
            new SellerLinkPersonRequest(CreateNewPerson: true, RowVersion: seller.RowVersion));
        link.EnsureSuccessStatusCode();

        using var lookup = await permittedClient.GetAsync($"{Pos}/suppliers?search={phone}");
        lookup.EnsureSuccessStatusCode();
        var row = Assert.Single((await lookup.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("items").EnumerateArray());
        Assert.Equal(new[] { "id", "name", "phone", "rowVersion" }, row.EnumerateObject().Select(property => property.Name).Order().ToArray());
        var request = Sale([StockLine(item.Id)]) with
        {
            Customer = new OrderCustomer("Typed buyer", "01011112222", Email: "other@example.test"),
            SupplierId = seller.Id,
            SupplierRowVersion = row.GetProperty("rowVersion").GetInt64(),
            IdempotencyKey = Guid.NewGuid().ToString()
        };
        foreach (var (missingPermission, deniedClient) in new[]
        {
            ("Sales.SelectPosSupplier", cashierClient),
            ("Sales.ViewCustomerContact", noContactClient),
            ("Sales.CreatePOS", noCreateClient)
        })
        {
            using var search = await deniedClient.GetAsync($"{Pos}/suppliers?search={phone}");
            using var preview = await TestSignIn.PostJsonAsync(deniedClient, $"{Pos}/preview", request);
            using var save = await TestSignIn.PostJsonAsync(deniedClient, $"{Pos}/sales", request);
            foreach (var response in new[] { search, preview, save })
                Assert.True(response.StatusCode == HttpStatusCode.Forbidden,
                    $"Missing {missingPermission}: {response.RequestMessage?.RequestUri} returned {response.StatusCode}");
        }

        var allowedPreview = await ReadAsync<PosPreview>(await TestSignIn.PostJsonAsync(permittedClient, $"{Pos}/preview", request));
        Assert.Equal(phone, allowedPreview.EvaluatedPhone);
        await AssertSelectionChangedAsync(permittedClient, request with { SupplierRowVersion = seller.RowVersion });
        using var sale = await TestSignIn.PostJsonAsync(permittedClient, $"{Pos}/sales", request);
        sale.EnsureSuccessStatusCode();
        await using var db = database.CreateRetailContext();
        var saved = await db.Orders.SingleAsync();
        Assert.Equal((seller.Id, seller.Name, phone), (saved.PosSupplierId, saved.CustomerName, saved.PhoneNumber));
        Assert.NotNull(saved.PosSupplierPersonId);
        Assert.Null(saved.UserAccountId);
        Assert.Null(saved.CustomerEmail);
        Assert.False(await db.Orders.AnyAsync(CustomerOwnership.OrdersOf([unrelatedAccountId], [phone])));
        Assert.Empty(await db.MoneyMovements.ToListAsync());
    }

    [Fact]
    public async Task Linked_supplier_keeps_order_invoice_and_warranty_after_supplier_and_account_phone_changes()
    {
        const string originalPhone = "01060000020";
        const string salePhone = "01060000021";
        const string laterSupplierPhone = "01060000022";
        const string outsider = "p07-supplier-outsider";
        const string account = "p07-linked-buyer";
        const string manager = "p07-linked-manager@example.test";
        const string cashier = "p07-linked-cashier@example.test";
        var database = await fixture.CreateDatabaseAsync();
        var accountId = await CustomerAdminTests.CustomerAsync(database, account, originalPhone);
        await CustomerAdminTests.CustomerAsync(database, outsider, salePhone);
        await using var identity = database.CreateIdentityContext();
        var personId = await identity.UserAccounts.Where(entry => entry.Id == accountId).Select(entry => entry.Person.Id).SingleAsync();
        await AdminApiFactory.StaffAsync(database, manager, "Purchasing.ManageSuppliers");
        var cashierId = await AdminApiFactory.StaffAsync(database, cashier, "Sales.CreatePOS", "Sales.ViewCustomerContact",
            "Sales.SelectPosSupplier", "Sales.FulfillStorePickup");
        var item = await database.CreateRetailServices().ReceiveItemAsync(new ReceiptLine("Linked supplier stock", "New", 1, 50m, 100m,
            SerialNumber: "P07-LINKED-SERIAL", WarrantyLabel: "Store warranty", WarrantyMonths: 6));
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var managerClient = await AdminApiFactory.SignedInAsync(factory, manager);
        using var cashierClient = await AdminApiFactory.SignedInAsync(factory, cashier);
        using var buyerClient = await AdminApiFactory.SignedInAsync(factory, $"{account}@example.test");
        using var outsiderClient = await AdminApiFactory.SignedInAsync(factory, $"{outsider}@example.test");
        await WarrantySwitch.SetAsync(factory.Services, true, cashierId);

        var sellerRequest = new SellerRequest("Person", "Linked Supplier", originalPhone, null, null, null, null, null);
        var seller = await ReadAsync<SellerView>(await TestSignIn.PostJsonAsync(managerClient, Purchasing, sellerRequest), HttpStatusCode.Created);
        var link = await ReadAsync<SellerPersonLinkResult>(await TestSignIn.PostJsonAsync(managerClient, $"{Purchasing}/{seller.Id}/link-person",
            new SellerLinkPersonRequest(PersonId: personId, RowVersion: seller.RowVersion)));
        Assert.Equal(personId, link.Seller.PersonId);
        Assert.True(link.Person.HasLoginAccount);
        var originalSelection = Assert.Single(await FindSuppliersAsync(cashierClient, originalPhone));
        var changedSeller = await ReadAsync<SellerView>(await TestSignIn.SendJsonAsync(managerClient, HttpMethod.Put, $"{Purchasing}/{seller.Id}",
            sellerRequest with { Phone = salePhone, RowVersion = originalSelection.RowVersion }));
        Assert.Equal(personId, changedSeller.PersonId);
        await ChangeAccountPhoneAsync(buyerClient, "01160000021");
        Assert.Empty(await FindSuppliersAsync(cashierClient, originalPhone));

        var request = Sale([StockLine(item.Id)], confirm: true) with
        {
            Customer = new OrderCustomer("Typed buyer", "01011112222", Email: $"{outsider}@example.test"),
            SupplierId = seller.Id,
            SupplierRowVersion = originalSelection.RowVersion,
            IdempotencyKey = Guid.NewGuid().ToString()
        };
        await AssertSelectionChangedAsync(cashierClient, request);
        var selection = Assert.Single(await FindSuppliersAsync(cashierClient, salePhone));
        Assert.Equal(new PosSupplierView(seller.Id, seller.Name, salePhone, changedSeller.RowVersion), selection);
        request = request with { SupplierRowVersion = selection.RowVersion };
        var preview = await ReadAsync<PosPreview>(await TestSignIn.PostJsonAsync(cashierClient, $"{Pos}/preview", request));
        Assert.Equal(salePhone, preview.EvaluatedPhone);
        var order = await ReadAsync<OrderView>(await TestSignIn.PostJsonAsync(cashierClient, $"{Pos}/sales", request));
        Assert.Equal((OrderStatus.Confirmed, seller.Name, salePhone), (order.Status, order.CustomerName, order.PhoneNumber));
        Assert.Null(order.CustomerEmail);

        var orderPath = $"{Retail}/orders/{order.Id}/status";
        foreach (var status in new[] { OrderStatus.Preparing, OrderStatus.Delivered })
            order = await ReadAsync<OrderView>(await TestSignIn.PostJsonAsync(cashierClient, orderPath, new { status, order.RowVersion }));
        var invoiceNumber = await AssertDocumentOwnershipAsync(buyerClient, outsiderClient, order, salePhone);

        var laterSeller = await ReadAsync<SellerView>(await TestSignIn.SendJsonAsync(managerClient, HttpMethod.Put, $"{Purchasing}/{seller.Id}",
            sellerRequest with { Phone = laterSupplierPhone, RowVersion = selection.RowVersion }));
        Assert.Equal(personId, laterSeller.PersonId);
        await ChangeAccountPhoneAsync(buyerClient, "01160000022");
        Assert.Empty(await FindSuppliersAsync(cashierClient, salePhone));
        Assert.Equal(laterSupplierPhone, Assert.Single(await FindSuppliersAsync(cashierClient, laterSupplierPhone)).Phone);
        Assert.Equal(invoiceNumber, await AssertDocumentOwnershipAsync(buyerClient, outsiderClient, order, salePhone));

        var unlinked = await ReadAsync<SellerView>(await TestSignIn.PostJsonAsync(managerClient, $"{Purchasing}/{seller.Id}/unlink-person",
            new PurchaseVersionRequest(laterSeller.RowVersion)));
        Assert.Null(unlinked.PersonId);
        Assert.Empty(await FindSuppliersAsync(cashierClient, laterSupplierPhone));
        await AssertSelectionChangedAsync(cashierClient, request with
        {
            SupplierRowVersion = unlinked.RowVersion,
            IdempotencyKey = Guid.NewGuid().ToString()
        });

        await using var db = database.CreateRetailContext();
        var saved = await db.Orders.SingleAsync();
        Assert.Equal((order.Id, seller.Id, personId, accountId, salePhone),
            (saved.Id, saved.PosSupplierId, saved.PosSupplierPersonId, saved.UserAccountId, saved.PhoneNumber));
        var warranty = await db.Warranties.SingleAsync();
        Assert.Equal((order.Id, accountId, salePhone), (warranty.OrderId, warranty.UserAccountId, warranty.PhoneNumber));
    }

    private static async Task AssertSelectionChangedAsync(HttpClient client, PosSaleRequest request)
    {
        foreach (var action in new[] { "preview", "sales" })
        {
            using var response = await TestSignIn.PostJsonAsync(client, $"{Pos}/{action}", request);
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("POS_SUPPLIER_SELECTION_CHANGED", problem.GetProperty("code").GetString());
        }
    }

    private static async Task<IReadOnlyList<PosSupplierView>> FindSuppliersAsync(HttpClient client, string phone) =>
        (await ReadAsync<PagedResult<PosSupplierView>>(await client.GetAsync($"{Pos}/suppliers?search={phone}"))).Items;

    private static async Task ChangeAccountPhoneAsync(HttpClient client, string phone)
    {
        var profile = await ReadAsync<CurrentIdentityUser>(await TestSignIn.SendJsonAsync(client, HttpMethod.Patch, "/api/v1/identity/profile",
            new UpdateIdentityProfileRequest("Linked Account", phone)));
        Assert.Equal(phone, profile.PhoneNumber);
    }

    private static async Task<string> AssertDocumentOwnershipAsync(HttpClient buyer, HttpClient outsider, OrderView order, string phone)
    {
        const string orders = "/api/v1/orders/mine";
        const string invoices = "/api/v1/invoices/mine";
        const string warranties = "/api/v1/warranties/mine";
        Assert.Equal(order.Id, Assert.Single(await ReadAsync<List<CustomerOrderView>>(await buyer.GetAsync(orders))).Id);
        Assert.Equal(order.Id, (await ReadAsync<CustomerOrderView>(await buyer.GetAsync($"{orders}/{order.Id}"))).Id);
        var invoice = Assert.Single(await ReadAsync<List<InvoiceSummaryView>>(await buyer.GetAsync(invoices)));
        Assert.Equal(order.Reference, invoice.OrderReference);
        var document = await ReadAsync<InvoiceDocument>(await buyer.GetAsync($"/api/v1/invoices/{invoice.AccessToken}"));
        Assert.Equal((invoice.Number, order.Reference, order.CustomerName, phone),
            (document.Invoice.Number, document.Invoice.OrderReference, document.Invoice.CustomerName, document.Invoice.PhoneNumber));
        var warranty = Assert.Single(await ReadAsync<List<WarrantyAccountView>>(await buyer.GetAsync(warranties)));
        Assert.Equal((order.Id, order.Reference, invoice.Number, "Store warranty"),
            (warranty.OrderId, warranty.OrderReference, warranty.InvoiceNumber, warranty.Label));
        Assert.Empty(await ReadAsync<List<CustomerOrderView>>(await outsider.GetAsync(orders)));
        using var deniedOrder = await outsider.GetAsync($"{orders}/{order.Id}");
        Assert.Equal(HttpStatusCode.NotFound, deniedOrder.StatusCode);
        Assert.Empty(await ReadAsync<List<InvoiceSummaryView>>(await outsider.GetAsync(invoices)));
        Assert.Empty(await ReadAsync<List<WarrantyAccountView>>(await outsider.GetAsync(warranties)));
        return invoice.Number;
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
