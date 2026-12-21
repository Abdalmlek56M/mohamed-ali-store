using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Addendum Package 4 (P06-DEC-01 ب):
/// Open-order customer contact & delivery address details correction (PUT /orders/{id}/customer-contact)
/// before shipping or pickup delivery (New/Confirmed/Preparing only), requiring BOTH Sales.ApproveOrder AND
/// Sales.ViewCustomerContact, preserving Governorate/fees/UserAccount/Person/reservation/items, re-checking blacklist
/// and coupon OncePerCustomer/MaxUses atomically without double use, auditing without leaking PII in OrderEvents,
/// and serializing cleanly under concurrency.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06AddendumPackage4CustomerContactTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid OwnerId { get; private set; }
        public HttpClient Owner { get; private set; } = null!;
        public HttpClient ApproveOnly { get; private set; } = null!;
        public HttpClient ContactOnly { get; private set; } = null!;
        public HttpClient Editor { get; private set; } = null!;
        public HttpClient OrdersViewerNoContact { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 14, 0, 0, TimeSpan.Zero));
            var database = await fixture.CreateDatabaseAsync();
            var factory = AdminApiFactory.Create(database.ConnectionString, services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
            });
            var env = new Env(database, factory, clock);
            await env.BootstrapAsync();
            return env;
        }

        private async Task BootstrapAsync()
        {
            OwnerId = await EmailCodeSignInTests.CreateAccountAsync(Database, "p06a-p4-owner@example.test", verified: true, active: true,
                roleCode: "Owner", PermissionCatalog.All.ToArray());
            await AdminApiFactory.StaffAsync(Database, "p06a-p4-approve@example.test", "Sales.ViewOrders", "Sales.ApproveOrder");
            await AdminApiFactory.StaffAsync(Database, "p06a-p4-contact@example.test", "Sales.ViewOrders", "Sales.ViewCustomerContact");
            await AdminApiFactory.StaffAsync(Database, "p06a-p4-editor@example.test", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.ViewCustomerContact");
            await AdminApiFactory.StaffAsync(Database, "p06a-p4-viewer@example.test", "Sales.ViewOrders");

            Owner = await AdminApiFactory.SignedInAsync(Factory, "p06a-p4-owner@example.test");
            ApproveOnly = await AdminApiFactory.SignedInAsync(Factory, "p06a-p4-approve@example.test");
            ContactOnly = await AdminApiFactory.SignedInAsync(Factory, "p06a-p4-contact@example.test");
            Editor = await AdminApiFactory.SignedInAsync(Factory, "p06a-p4-editor@example.test");
            OrdersViewerNoContact = await AdminApiFactory.SignedInAsync(Factory, "p06a-p4-viewer@example.test");
            _clients.AddRange([Owner, ApproveOnly, ContactOnly, Editor, OrdersViewerNoContact]);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, OwnerId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with { DefaultFee = 100m, FreeShippingEnabled = false }, current.RowVersion, OwnerId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with { ShippingPaidUpfront = false, DepositRequired = false }, current.RowVersion, OwnerId);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            CashAccountId = (await db.MoneyAccounts.AsNoTracking().FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive)).Id;
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<OrderView> ReloadAsync(Guid id) =>
            (await Retail.Orders.GetAdminOrderDetailAsync(id, false)).Order;

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task Contact_correction_requires_both_permissions_normalizes_preserves_governorate_fees_reservation_and_avoids_pii_leak_in_events()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P4 Case", "New", 3, 1000m, 2000m));
        await env.Retail.PublishAsync(item);

        // Guest delivery order without email
        var guest = env.NewAnonymousClient();
        using var cDel = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Guest Typo", phone = "01099990001", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Old Area", street = "Old St", building = "1" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, cDel.StatusCode);
        var delId = (await cDel.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var delOrder = await env.ReloadAsync(delId);

        // Confirm order so ReservedUntilUtc and stock items are bound
        using (var conf = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{delId}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delOrder.RowVersion }))
            delOrder = (await conf.Content.ReadFromJsonAsync<OrderView>())!;
        var reservedBefore = delOrder.ReservedUntilUtc;
        Assert.NotNull(reservedBefore);
        var unitBefore = delOrder.Items.Single().Components.Single().UnitId;

        var updatePayload = new
        {
            phone = "+20 109 999 0002",
            phoneHasWhatsApp = false,
            whatsAppNumber = "+20 111 222 3333",
            customerEmail = "  FIXED@EXAMPLE.TEST  ",
            address = new
            {
                governorate = "ALX", // MUST be ignored — Governorate cannot change!
                area = "Heliopolis",
                street = "Merghany St",
                building = "15",
                landmark = "Near Metro"
            },
            rowVersion = delOrder.RowVersion,
            note = "Customer called from 01099887766 · update flat 14B"
        };

        // Permission matrix: ApproveOrder only -> 403; ViewCustomerContact only -> 403; BOTH -> 200
        using (var r1 = await TestSignIn.SendJsonAsync(env.ApproveOnly, HttpMethod.Put, $"/api/v1/admin/retail/orders/{delId}/customer-contact", updatePayload))
            Assert.Equal(HttpStatusCode.Forbidden, r1.StatusCode);
        using (var r2 = await TestSignIn.SendJsonAsync(env.ContactOnly, HttpMethod.Put, $"/api/v1/admin/retail/orders/{delId}/customer-contact", updatePayload))
            Assert.Equal(HttpStatusCode.Forbidden, r2.StatusCode);

        using (var ok = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{delId}/customer-contact", updatePayload))
        {
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            delOrder = (await ok.Content.ReadFromJsonAsync<OrderView>())!;
        }

        // Normalized contact + updated address details; Governorate, DeliveryFee, Total, reservation, and items untouched!
        Assert.Equal("01099990002", delOrder.PhoneNumber);
        Assert.False(delOrder.PhoneHasWhatsApp);
        Assert.Equal("01112223333", delOrder.WhatsAppNumber);
        Assert.Equal("fixed@example.test", delOrder.CustomerEmail);
        Assert.NotNull(delOrder.Address);
        Assert.Equal("C", delOrder.Address!.Governorate);
        Assert.Equal("Heliopolis", delOrder.Address.Area);
        Assert.Equal("Merghany St", delOrder.Address.Street);
        Assert.Equal("15", delOrder.Address.Building);
        Assert.Equal("Near Metro", delOrder.Address.Landmark);
        Assert.Equal(100m, delOrder.DeliveryFee);
        Assert.Equal(2100m, delOrder.Total);
        Assert.Equal(reservedBefore, delOrder.ReservedUntilUtc);
        Assert.Equal(unitBefore, delOrder.Items.Single().Components.Single().UnitId);

        // Clearing optional email on guest order works cleanly
        using (var clearEmail = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{delId}/customer-contact", new
        {
            phone = "01099990002",
            phoneHasWhatsApp = true,
            whatsAppNumber = (string?)null,
            customerEmail = (string?)null,
            address = (object?)null,
            rowVersion = delOrder.RowVersion
        }))
        {
            Assert.Equal(HttpStatusCode.OK, clearEmail.StatusCode);
            delOrder = (await clearEmail.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Null(delOrder.CustomerEmail);
        Assert.True(delOrder.PhoneHasWhatsApp);
        Assert.Null(delOrder.WhatsAppNumber);
        Assert.Equal("Heliopolis", delOrder.Address!.Area); // omitting address preserves existing address

        // Audit trail contains before/after diff in audit_entries
        await using (var auditDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<SecurityAuditDbContext>>().CreateDbContextAsync())
        {
            var changes = await auditDb.AuditEntries.AsNoTracking()
                .Where(a => a.Entity == "store_orders" && a.EntityId == delId.ToString())
                .Select(a => a.Changes)
                .ToListAsync();
            Assert.Contains(changes, c => c.Contains("01099990001") && c.Contains("01099990002"));
            Assert.Contains(changes, c => c.Contains("Heliopolis"));
        }

        // Staff WITHOUT Sales.ViewCustomerContact reading order detail sees NO raw PII in events or fields!
        var redactedDetail = await env.OrdersViewerNoContact.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{delId}");
        Assert.NotNull(redactedDetail);
        var eventsJson = JsonSerializer.Serialize(redactedDetail!.Order.Events);
        Assert.Contains("Contact:Updated", eventsJson);
        Assert.DoesNotContain("01099990002", eventsJson);
        Assert.DoesNotContain("01112223333", eventsJson);
        Assert.DoesNotContain("fixed@example.test", eventsJson);
        Assert.DoesNotContain("Merghany St", eventsJson);
        Assert.DoesNotContain("01099887766", eventsJson);
        Assert.DoesNotContain("14B", eventsJson);
        var list = await env.OrdersViewerNoContact.GetFromJsonAsync<OrderView[]>("/api/v1/admin/retail/orders");
        Assert.NotNull(list);
        var limited = Assert.Single(list, order => order.Id == delId);
        foreach (var view in new[] { limited, redactedDetail.Order, OrderMapping.Redact(delOrder, false, true) })
        {
            var changes = view.Events.Where(entry => entry.EventType == "Contact:Updated").ToList();
            Assert.NotEmpty(changes);
            Assert.All(changes, entry => Assert.Null(entry.Notes));
        }
        Assert.Contains(OrderMapping.Redact(delOrder, true, false).Events,
            entry => entry.EventType == "Contact:Updated" && entry.Notes?.Contains(updatePayload.note) == true);

        // Pickup order rejects delivery address (400) while allowing phone/email update
        using var cPick = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Pickup Guest", phone = "01099991111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var pickId = (await cPick.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var pickOrd = await env.ReloadAsync(pickId);
        using (var badAddr = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{pickId}/customer-contact", new
        {
            phone = "01099991112",
            phoneHasWhatsApp = true,
            address = new { area = "Maadi", street = "Road 9" },
            rowVersion = pickOrd.RowVersion
        }))
            Assert.Equal(HttpStatusCode.BadRequest, badAddr.StatusCode);

        using (var okPick = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{pickId}/customer-contact", new
        {
            phone = "01099991112",
            phoneHasWhatsApp = true,
            customerEmail = "pickup-fixed@example.test",
            rowVersion = pickOrd.RowVersion
        }))
            Assert.Equal(HttpStatusCode.OK, okPick.StatusCode);
    }

    [Fact]
    public async Task Signed_in_account_is_untouched_and_statuses_after_preparing_are_locked_and_blacklist_conflicts_roll_back_atomically()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P4 Mouse", "New", 4, 300m, 600m));
        await env.Retail.PublishAsync(item);

        // Signed-in customer places Delivery order
        var custEmail = "signedin-p4@example.test";
        var custId = await EmailCodeSignInTests.CreateAccountAsync(env.Database, custEmail, verified: true, active: true, roleCode: "Customer");
        var custClient = await AdminApiFactory.SignedInAsync(env.Factory, custEmail);
        using (custClient)
        {
            using var c = await TestSignIn.PostJsonAsync(custClient, "/api/v1/orders", new
            {
                customer = new { name = "Signed Customer", phone = "01066660001", phoneHasWhatsApp = true, email = custEmail },
                fulfillmentMethod = OrderFulfillment.Delivery,
                address = new { governorate = "C", area = "Zamalek", street = "26 July" },
                paymentMethod = OrderPaymentMethod.CashOnDelivery,
                items = new[] { new { stockItemId = item.Id, quantity = 1 } },
                termsAccepted = true
            });
            Assert.Equal(HttpStatusCode.OK, c.StatusCode);
            var orderId = (await c.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
            var order = await env.ReloadAsync(orderId);

            // Edit order phone & email -> UserAccount and Person in Identity MUST remain untouched!
            using (var ed = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{orderId}/customer-contact", new
            {
                phone = "01066660009",
                phoneHasWhatsApp = true,
                customerEmail = "other-order-email@example.test",
                rowVersion = order.RowVersion
            }))
            {
                Assert.Equal(HttpStatusCode.OK, ed.StatusCode);
                order = (await ed.Content.ReadFromJsonAsync<OrderView>())!;
            }
            Assert.Equal("01066660009", order.PhoneNumber);
            Assert.Equal("other-order-email@example.test", order.CustomerEmail);

            await using (var idDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
            {
                var acc = await idDb.UserAccounts.Include(u => u.Person).AsNoTracking().SingleAsync(u => u.Id == custId);
                Assert.Equal(custEmail, acc.Email);
                Assert.Equal(custEmail, acc.Person.Email);
            }

            // Editable in Preparing, then LOCKED in Shipped, Delivered, Completed!
            foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing })
            {
                using var s = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/status",
                    new { status = st, rowVersion = order.RowVersion });
                order = (await s.Content.ReadFromJsonAsync<OrderView>())!;
            }
            using (var edPrep = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{orderId}/customer-contact", new
            {
                phone = "01066660010",
                phoneHasWhatsApp = true,
                customerEmail = "other-order-email@example.test",
                rowVersion = order.RowVersion
            }))
            {
                Assert.Equal(HttpStatusCode.OK, edPrep.StatusCode);
                order = (await edPrep.Content.ReadFromJsonAsync<OrderView>())!;
            }

            // Shipped -> 409 ORDER_CONTACT_EDIT_LOCKED
            using (var ship = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/status",
                new { status = OrderStatus.Shipped, rowVersion = order.RowVersion }))
                order = (await ship.Content.ReadFromJsonAsync<OrderView>())!;
            using (var edShip = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{orderId}/customer-contact", new
            {
                phone = "01066660011",
                phoneHasWhatsApp = true,
                rowVersion = order.RowVersion
            }))
            {
                Assert.Equal(HttpStatusCode.Conflict, edShip.StatusCode);
                using var doc = JsonDocument.Parse(await edShip.Content.ReadAsStringAsync());
                Assert.Equal("ORDER_CONTACT_EDIT_LOCKED", doc.RootElement.GetProperty("code").GetString());
            }

            // Delivered & Completed -> 409 ORDER_CONTACT_EDIT_LOCKED
            using (var del = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/status",
                new { status = OrderStatus.Delivered, rowVersion = order.RowVersion }))
                order = (await del.Content.ReadFromJsonAsync<OrderView>())!;
            using (var edDel = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{orderId}/customer-contact", new
            {
                phone = "01066660011",
                phoneHasWhatsApp = true,
                rowVersion = order.RowVersion
            }))
                Assert.Equal(HttpStatusCode.Conflict, edDel.StatusCode);

            using (var pay = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/payments",
                new { method = OrderPaymentMethod.Cash, amount = order.Total, moneyAccountId = env.CashAccountId, rowVersion = order.RowVersion }))
                order = (await pay.Content.ReadFromJsonAsync<OrderView>())!;
            using (var comp = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/complete",
                new { rowVersion = order.RowVersion }))
                order = (await comp.Content.ReadFromJsonAsync<OrderView>())!;
            using (var edComp = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{orderId}/customer-contact", new
            {
                phone = "01066660011",
                phoneHasWhatsApp = true,
                rowVersion = order.RowVersion
            }))
                Assert.Equal(HttpStatusCode.Conflict, edComp.StatusCode);
        }

        // Blacklist checks: add 01088887777 to blacklist
        using (var bl = await TestSignIn.PostJsonAsync(env.Owner, "/api/v1/admin/retail/blacklist", new
        {
            name = "Blocked Person",
            phone = "01088887777",
            reason = "Repeated refusal"
        }))
            Assert.Equal(HttpStatusCode.OK, bl.StatusCode);

        var guest = env.NewAnonymousClient();
        // Order in New: updating to blacklisted phone succeeds & flags IsBlacklisted = true
        using var cNew = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "New Order", phone = "01088880001", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var newId = (await cNew.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var newOrd = await env.ReloadAsync(newId);
        Assert.False(newOrd.IsBlacklisted);
        using (var edBlNew = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{newId}/customer-contact", new
        {
            phone = "01088887777",
            phoneHasWhatsApp = true,
            rowVersion = newOrd.RowVersion
        }))
        {
            Assert.Equal(HttpStatusCode.OK, edBlNew.StatusCode);
            newOrd = (await edBlNew.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.True(newOrd.IsBlacklisted);

        // Cancelled order -> 409 ORDER_CONTACT_EDIT_LOCKED
        using (var canc = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{newId}/status",
            new { status = OrderStatus.Cancelled, rowVersion = newOrd.RowVersion }))
            newOrd = (await canc.Content.ReadFromJsonAsync<OrderView>())!;
        using (var edCanc = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{newId}/customer-contact", new
        {
            phone = "01088880002",
            phoneHasWhatsApp = true,
            rowVersion = newOrd.RowVersion
        }))
            Assert.Equal(HttpStatusCode.Conflict, edCanc.StatusCode);

        // Confirmed unpaid order: updating to blacklisted phone -> 409 BLACKLIST_CONFLICT with ZERO partial effects!
        using var cConf = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Confirmed Unpaid", phone = "01088880003", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Dokki", street = "Original St" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var confId = (await cConf.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var confOrd = await env.ReloadAsync(confId);
        using (var cf = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{confId}/status",
            new { status = OrderStatus.Confirmed, rowVersion = confOrd.RowVersion }))
            confOrd = (await cf.Content.ReadFromJsonAsync<OrderView>())!;

        using (var blReject = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{confId}/customer-contact", new
        {
            phone = "01088887777",
            phoneHasWhatsApp = true,
            customerEmail = "should-not-save@example.test",
            address = new { area = "New Area", street = "New St" },
            rowVersion = confOrd.RowVersion
        }))
        {
            Assert.Equal(HttpStatusCode.Conflict, blReject.StatusCode);
            using var doc = JsonDocument.Parse(await blReject.Content.ReadAsStringAsync());
            Assert.Equal("BLACKLIST_CONFLICT", doc.RootElement.GetProperty("code").GetString());
        }
        var afterReject = await env.ReloadAsync(confId);
        Assert.Equal("01088880003", afterReject.PhoneNumber);
        Assert.Null(afterReject.CustomerEmail);
        Assert.Equal("Dokki", afterReject.Address!.Area);
        Assert.Equal(confOrd.RowVersion, afterReject.RowVersion);
    }

    [Fact]
    public async Task Coupon_once_per_customer_and_concurrency_against_checkout_shipping_and_cancel_prevent_double_use_and_races()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P4 Headset", "New", 10, 500m, 1000m));
        await env.Retail.PublishAsync(item);

        // Create OncePerCustomer coupon ONCE50
        using (var cp = await TestSignIn.PostJsonAsync(env.Owner, "/api/v1/admin/retail/coupons", new
        {
            code = "ONCE50",
            sourceName = "Once per customer test",
            discountKind = "Amount",
            discountValue = 50m,
            isActive = true,
            oncePerCustomer = true,
            allowWithOffers = true
        }))
            Assert.True(cp.IsSuccessStatusCode, await cp.Content.ReadAsStringAsync());

        var guest = env.NewAnonymousClient();
        // Order 1 uses ONCE50 with 01077771111
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Coupon User 1", phone = "01077771111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, c1.StatusCode);

        // Order 2 uses ONCE50 with typo phone 01077772222
        using var c2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Coupon User 2", phone = "01077772222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, c2.StatusCode);
        var o2Id = (await c2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o2 = await env.ReloadAsync(o2Id);

        // Changing Order 2 phone to 01077771111 (already used ONCE50) -> 409 COUPON_ALREADY_USED, zero partial change!
        using (var dupCoupon = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{o2Id}/customer-contact", new
        {
            phone = "01077771111",
            phoneHasWhatsApp = true,
            customerEmail = "must-not-save@example.test",
            rowVersion = o2.RowVersion
        }))
        {
            Assert.Equal(HttpStatusCode.Conflict, dupCoupon.StatusCode);
            using var doc = JsonDocument.Parse(await dupCoupon.Content.ReadAsStringAsync());
            Assert.Equal("COUPON_ALREADY_USED", doc.RootElement.GetProperty("code").GetString());
        }
        var o2AfterDup = await env.ReloadAsync(o2Id);
        Assert.Equal("01077772222", o2AfterDup.PhoneNumber);
        Assert.Null(o2AfterDup.CustomerEmail);

        // Changing Order 2 phone to fresh 01077773333 -> 200 OK; old 01077772222 is freed, 01077773333 is now bound!
        using (var fixPhone = await TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{o2Id}/customer-contact", new
        {
            phone = "01077773333",
            phoneHasWhatsApp = true,
            rowVersion = o2AfterDup.RowVersion
        }))
            Assert.Equal(HttpStatusCode.OK, fixPhone.StatusCode);

        // New checkout with 01077773333 and ONCE50 MUST now fail (400 AlreadyUsed)
        using (var reuseNew = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Reuse Blocked", phone = "01077773333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        }))
            Assert.Equal(HttpStatusCode.BadRequest, reuseNew.StatusCode);

        // Old typo phone 01077772222 is freed and can now legitimately use ONCE50!
        using (var freedOld = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Freed Old Phone", phone = "01077772222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        }))
            Assert.Equal(HttpStatusCode.OK, freedOld.StatusCode);

        // Concurrency 1: Edit Order 3's phone to 01077774444 (with ONCE50) VS new Checkout with 01077774444 (with ONCE50) -> AT MOST ONE succeeds!
        using var c3 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Coupon Edit", phone = "01077775555", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o3Id = (await c3.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o3 = await env.ReloadAsync(o3Id);

        var guest2 = env.NewAnonymousClient();
        var editCouponTask = TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{o3Id}/customer-contact", new
        {
            phone = "01077774444",
            phoneHasWhatsApp = true,
            rowVersion = o3.RowVersion
        });
        var checkoutCouponTask = TestSignIn.PostJsonAsync(guest2, "/api/v1/orders", new
        {
            customer = new { name = "Race Coupon Checkout", phone = "01077774444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            couponCode = "ONCE50",
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var couponRace = await Task.WhenAll(editCouponTask, checkoutCouponTask);
        using var rEditC = couponRace[0];
        using var rChkC = couponRace[1];
        Assert.NotEqual(HttpStatusCode.InternalServerError, rEditC.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, rChkC.StatusCode);
        var okCouponCount = (rEditC.StatusCode == HttpStatusCode.OK ? 1 : 0) + (rChkC.StatusCode == HttpStatusCode.OK ? 1 : 0);
        Assert.Equal(1, okCouponCount);
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var usesFor4444 = await db.Orders.AsNoTracking()
                .CountAsync(o => o.CouponCode == "ONCE50" && o.Status != OrderStatus.Cancelled && o.PhoneNumber == "01077774444");
            Assert.Equal(1, usesFor4444);
        }

        // Concurrency 2: Edit contact VS Shipped on Preparing delivery order -> linearizable, zero 500
        using var c4 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Ship Buyer", phone = "01077776661", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Maadi", street = "St 1" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o4Id = (await c4.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o4 = await env.ReloadAsync(o4Id);
        foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing })
        {
            using var s = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o4Id}/status",
                new { status = st, rowVersion = o4.RowVersion });
            o4 = (await s.Content.ReadFromJsonAsync<OrderView>())!;
        }

        var tEditShip = TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{o4Id}/customer-contact", new
        {
            phone = "01077776662",
            phoneHasWhatsApp = true,
            rowVersion = o4.RowVersion
        });
        var tShip = TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o4Id}/status",
            new { status = OrderStatus.Shipped, rowVersion = o4.RowVersion });
        var shipRace = await Task.WhenAll(tEditShip, tShip);
        using var rEdS = shipRace[0];
        using var rShS = shipRace[1];
        Assert.NotEqual(HttpStatusCode.InternalServerError, rEdS.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, rShS.StatusCode);
        Assert.Contains(HttpStatusCode.OK, new[] { rEdS.StatusCode, rShS.StatusCode });
        Assert.Contains(HttpStatusCode.Conflict, new[] { rEdS.StatusCode, rShS.StatusCode });

        // Concurrency 3: Edit contact VS Cancelled -> linearizable, zero 500
        using var c5 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Cancel Buyer", phone = "01077776671", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o5Id = (await c5.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o5 = await env.ReloadAsync(o5Id);
        var tEditCanc = TestSignIn.SendJsonAsync(env.Editor, HttpMethod.Put, $"/api/v1/admin/retail/orders/{o5Id}/customer-contact", new
        {
            phone = "01077776672",
            phoneHasWhatsApp = true,
            rowVersion = o5.RowVersion
        });
        var tCanc = TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o5Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = o5.RowVersion });
        var cancRace = await Task.WhenAll(tEditCanc, tCanc);
        using var rEdC = cancRace[0];
        using var rCaC = cancRace[1];
        Assert.NotEqual(HttpStatusCode.InternalServerError, rEdC.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, rCaC.StatusCode);
        Assert.Contains(HttpStatusCode.OK, new[] { rEdC.StatusCode, rCaC.StatusCode });
        Assert.Contains(HttpStatusCode.Conflict, new[] { rEdC.StatusCode, rCaC.StatusCode });
    }
}
