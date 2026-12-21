using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using SkiaSharp;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Package 5: Guest & customer tracking boundaries, 90-day rating expiry (P06-BUG-21),
/// customer timeline cancelled step for CustomerCancelled & ReservationExpired:Released (P06-BUG-22),
/// receipt cleanup safety & Cache-Control: no-store (P06-BUG-24), customer ownership & ViewAs & staff redaction,
/// and order email totals (P06-BUG-25), stage timing, no-email/no-duplicate rules, and outbox retry -> DeadLetter.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06Package5TrackingAndEmailsTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class FaultingDeleteMediaStorage(ICatalogMediaStorage inner) : ICatalogMediaStorage
    {
        public string? FailDeleteForKey { get; set; }
        public int DeleteAttempts { get; private set; }

        public Task<CatalogStoredMedia> SaveImageAsync(Guid productId, Guid imageId, CatalogImageUpload image,
            ImageWatermark? watermark = null, CancellationToken cancellationToken = default) =>
            inner.SaveImageAsync(productId, imageId, image, watermark, cancellationToken);

        public Task<string> SaveAssetImageAsync(string collection, Guid ownerId, Guid assetId, CatalogImageUpload image,
            CancellationToken cancellationToken = default) =>
            inner.SaveAssetImageAsync(collection, ownerId, assetId, image, cancellationToken);

        public Task<CatalogStoredMedia> SaveContentImageAsync(Guid assetId, CatalogImageUpload image, bool replace,
            ImageWatermark? watermark = null, CancellationToken cancellationToken = default) =>
            inner.SaveContentImageAsync(assetId, image, replace, watermark, cancellationToken);

        public Task<string> SaveSettingsLogoAsync(string kind, CatalogImageUpload image, CancellationToken cancellationToken = default) =>
            inner.SaveSettingsLogoAsync(kind, image, cancellationToken);

        public Task<string> SavePrivateImageAsync(string area, Guid ownerId, CatalogImageUpload image, CancellationToken cancellationToken = default) =>
            inner.SavePrivateImageAsync(area, ownerId, image, cancellationToken);

        public bool Exists(string storageKey) => inner.Exists(storageKey);
        public Stream OpenRead(string storageKey) => inner.OpenRead(storageKey);
        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default) => inner.DeleteAsync(storageKey, cancellationToken);
        public Task<IReadOnlyList<StoredMediaFile>> ListFilesAsync(CancellationToken cancellationToken = default) => inner.ListFilesAsync(cancellationToken);

        public Task DeleteStorageKeyAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            DeleteAttempts++;
            if (FailDeleteForKey is not null && string.Equals(storageKey, FailDeleteForKey, StringComparison.Ordinal))
                throw new IOException("Simulated disk lock while deleting previous transfer receipt.");
            return inner.DeleteStorageKeyAsync(storageKey, cancellationToken);
        }
    }

    private sealed class ControllableEmailProvider(InMemoryTestEmailProvider inner) : IEmailProvider
    {
        public bool FailOrderUpdates { get; set; }

        public Task SendEmailCodeAsync(EmailCodeMessage message, CancellationToken cancellationToken = default) =>
            inner.SendEmailCodeAsync(message, cancellationToken);

        public Task SendStaffInvitationAsync(StaffInvitationMessage message, CancellationToken cancellationToken = default) =>
            inner.SendStaffInvitationAsync(message, cancellationToken);

        public Task SendEmailChangeVerificationAsync(EmailChangeMessage message, CancellationToken cancellationToken = default) =>
            inner.SendEmailChangeVerificationAsync(message, cancellationToken);

        public Task SendNewDeviceSignInAsync(NewDeviceSignInMessage message, CancellationToken cancellationToken = default) =>
            inner.SendNewDeviceSignInAsync(message, cancellationToken);

        public Task SendOrderUpdateAsync(OrderEmailMessage message, CancellationToken cancellationToken = default)
        {
            if (FailOrderUpdates) throw new InvalidOperationException("Simulated SMTP outage.");
            return inner.SendOrderUpdateAsync(message, cancellationToken);
        }

        public Task SendBackInStockAsync(BackInStockEmailMessage message, CancellationToken cancellationToken = default) =>
            inner.SendBackInStockAsync(message, cancellationToken);

        public Task SendReturnUpdateAsync(ReturnEmailMessage message, CancellationToken cancellationToken = default) =>
            inner.SendReturnUpdateAsync(message, cancellationToken);

        public Task SendAdminOrderAlertAsync(AdminOrderAlertMessage message, CancellationToken cancellationToken = default) =>
            inner.SendAdminOrderAlertAsync(message, cancellationToken);
    }

    private sealed class Env : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; }
        public IdentityLoginApiFactory Factory { get; }
        public MutableTimeProvider Clock { get; }
        public RetailTestServices Retail { get; }
        public Guid AdminId { get; private set; }
        public HttpClient Admin { get; private set; } = null!;
        public FaultingDeleteMediaStorage? FaultingStorage { get; }
        public ControllableEmailProvider? ControllableEmail { get; }
        public InMemoryTestEmailProvider Mailbox => Factory.Services.GetRequiredService<InMemoryTestEmailProvider>();

        private Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock,
            FaultingDeleteMediaStorage? faultingStorage, ControllableEmailProvider? controllableEmail)
        {
            Database = database;
            Factory = factory;
            Clock = clock;
            Retail = database.CreateRetailServices(clock);
            FaultingStorage = faultingStorage;
            ControllableEmail = controllableEmail;
        }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture,
            Func<OwnerBootstrapDatabase, Task>? seedExtraAccounts = null,
            bool wrapStorageForDeleteFault = false,
            bool useControllableEmail = false)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
            var database = await fixture.CreateDatabaseAsync();

            var adminId = await AdminApiFactory.StaffAsync(database, "p06-p5-admin@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder",
                "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Inventory.ViewCosts", "Inventory.ViewSerials",
                "Customers.View", "Customers.Manage");

            if (seedExtraAccounts is not null)
                await seedExtraAccounts(database);

            FaultingDeleteMediaStorage? faultingStorage = null;
            ControllableEmailProvider? controllableEmail = null;

            var factory = AdminApiFactory.Create(database.ConnectionString, services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);

                if (wrapStorageForDeleteFault)
                {
                    var existing = services.LastOrDefault(d => d.ServiceType == typeof(ICatalogMediaStorage));
                    if (existing is not null) services.Remove(existing);
                    services.AddSingleton<ICatalogMediaStorage>(sp =>
                    {
                        var options = sp.GetRequiredService<CatalogMediaOptions>();
                        var processor = sp.GetRequiredService<ICatalogImageProcessor>();
                        var inner = new LocalCatalogMediaStorage(options, processor);
                        faultingStorage = new FaultingDeleteMediaStorage(inner);
                        return faultingStorage;
                    });
                }

                if (useControllableEmail)
                {
                    services.RemoveAll<IEmailProvider>();
                    services.AddSingleton<IEmailProvider>(sp =>
                    {
                        var inner = sp.GetRequiredService<InMemoryTestEmailProvider>();
                        controllableEmail = new ControllableEmailProvider(inner);
                        return controllableEmail;
                    });
                }
            });

            // Force provider instantiation if needed
            if (wrapStorageForDeleteFault) _ = factory.Services.GetRequiredService<ICatalogMediaStorage>();
            if (useControllableEmail) _ = factory.Services.GetRequiredService<IEmailProvider>();

            var env = new Env(database, factory, clock, faultingStorage, controllableEmail) { AdminId = adminId };
            env.Admin = await AdminApiFactory.SignedInAsync(factory, "p06-p5-admin@example.test");
            env._clients.Add(env.Admin);

            using (var scope = factory.Services.CreateScope())
            {
                var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
                var created = await policies.CreateVersionAsync("Terms");
                var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
                await policies.PublishAsync(saved.Id, saved.RowVersion);

                var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
                var current = await settings.GetAdminAsync();
                await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, adminId);
                current = await settings.GetAdminAsync();
                await settings.UpdateSectionAsync(current.StoreInfo with { Email = "ops@mohamedalistore.test" }, current.RowVersion, adminId);
                current = await settings.GetAdminAsync();
                await settings.UpdateSectionAsync(current.Shipping with
                {
                    DefaultFee = 75m,
                    PickupEnabled = true,
                    FreeShippingEnabled = false
                }, current.RowVersion, adminId);
                current = await settings.GetAdminAsync();
                await settings.UpdateSectionAsync(current.Payment with
                {
                    CashOnDeliveryEnabled = true,
                    InstaPayEnabled = true,
                    InstaPayAddress = "store@instapay",
                    ShippingPaidUpfront = false,
                    DepositPercent = 0m,
                    InstaPayInstructions = "Transfer to instapay@mas"
                }, current.RowVersion, adminId);
                current = await settings.GetAdminAsync();
                await settings.UpdateSectionAsync(current.Sales with
                {
                    ReservationHours = 24,
                    ReservationAutoRelease = true
                }, current.RowVersion, adminId);
            }

            return env;
        }

        public HttpClient NewAnon()
        {
            var c = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(c);
            return c;
        }

        public async Task<HttpClient> SignedInAsync(string email)
        {
            var c = await AdminApiFactory.SignedInAsync(Factory, email);
            _clients.Add(c);
            return c;
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var c in _clients) c.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private static byte[] ValidPngBytes()
    {
        using var bitmap = new SKBitmap(24, 24);
        using var canvas = new SKCanvas(bitmap);
        canvas.Clear(SKColors.SteelBlue);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 90);
        return data.ToArray();
    }

    private static async Task<HttpResponseMessage> UploadReceiptAsync(HttpClient client, string token)
    {
        var csrf = await TestSignIn.CsrfAsync(client);
        using var form = new MultipartFormDataContent();
        var bytes = new ByteArrayContent(ValidPngBytes());
        bytes.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(bytes, "image", "receipt.png");
        using var req = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/track/{token}/transfer-receipt") { Content = form };
        req.Headers.Add("X-CSRF-TOKEN", csrf);
        return await client.SendAsync(req);
    }

    private static object CheckoutPayload(string itemCode, string fulfillment = OrderFulfillment.Delivery,
        string paymentMethod = OrderPaymentMethod.CashOnDelivery, string? email = "guest@example.test",
        string phone = "01012345678", string? couponCode = null, string? idempotencyKey = null, string name = "Tarek Mansour") => new
    {
        customer = new { name, phone, phoneHasWhatsApp = true, email },
        fulfillmentMethod = fulfillment,
        address = fulfillment == OrderFulfillment.Delivery
            ? new { governorate = "C", area = "Maadi", street = "9 Street Secret", building = "Tower 12B", landmark = "Hidden Landmark" }
            : null,
        paymentMethod,
        items = new[] { new { code = itemCode, quantity = 1 } },
        termsAccepted = true,
        couponCode,
        idempotencyKey
    };

    private static async Task<OrderView> MoveStatusAsync(HttpClient admin, Guid orderId, string status, long rowVersion, string? notes = null)
    {
        using var resp = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/status",
            new { status, notes, rowVersion });
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<OrderView>())!;
    }

    [Fact]
    public async Task P06_BUG_21_and_24_guest_tracking_masks_pii_blocks_expired_rating_sets_no_store_and_survives_receipt_delete_failure()
    {
        await using var env = await Env.StartAsync(fixture, wrapStorageForDeleteFault: true);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 Track GPU", "New", 2, 700m, 1500m,
            SerialNumbers: ["SN-TRACK-SECRET-1", "SN-TRACK-SECRET-2"]));
        await env.Retail.PublishAsync(item);

        var guest = env.NewAnon();
        using var place1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Delivery, OrderPaymentMethod.InstaPay, "secret-guest@example.test", "01012345678"));
        Assert.Equal(HttpStatusCode.OK, place1.StatusCode);
        var order1 = (await place1.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // 1) Upload first receipt -> verify Cache-Control: no-store (P06-BUG-24)
        using var up1 = await UploadReceiptAsync(guest, order1.TrackingToken);
        Assert.Equal(HttpStatusCode.OK, up1.StatusCode);
        Assert.Contains("no-store", up1.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);

        string firstStorageKey;
        await using (var db = env.Database.CreateRetailContext())
            firstStorageKey = (await db.Orders.AsNoTracking().SingleAsync(o => o.Id == order1.Id)).TransferReceiptStorageKey!;
        Assert.False(string.IsNullOrWhiteSpace(firstStorageKey));

        // 2) Replace receipt while old file deletion throws IOException -> must STILL return 200 OK after DB commit (P06-BUG-24)
        env.FaultingStorage!.FailDeleteForKey = firstStorageKey;
        using var up2 = await UploadReceiptAsync(guest, order1.TrackingToken);
        Assert.Equal(HttpStatusCode.OK, up2.StatusCode);
        Assert.Contains("no-store", up2.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);
        Assert.True(env.FaultingStorage.DeleteAttempts >= 1);
        env.FaultingStorage.FailDeleteForKey = null;

        // 3) GET /track/{token}: Cache-Control: no-store, masked phone, ZERO PII/cost/serial/token leakage
        using var trackResp = await guest.GetAsync($"/api/v1/track/{order1.TrackingToken}");
        Assert.Equal(HttpStatusCode.OK, trackResp.StatusCode);
        Assert.Contains("no-store", trackResp.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);
        var trackRaw = await trackResp.Content.ReadAsStringAsync();
        var track = JsonSerializer.Deserialize<TrackingView>(trackRaw, JsonSerializerOptions.Web)!;
        Assert.Equal("010••••••78", track.MaskedPhone);
        Assert.Equal("Maadi", track.Area);
        Assert.False(track.DetailsHidden);
        Assert.False(track.CanRate);
        Assert.DoesNotContain("Tarek Mansour", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secret-guest@example.test", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("9 Street Secret", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Tower 12B", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Hidden Landmark", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("01012345678", trackRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("SN-TRACK-SECRET", trackRaw, StringComparison.Ordinal);
        Assert.DoesNotContain(order1.TrackingToken, trackRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("costAmount", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("netProfit", trackRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("isBlacklisted", trackRaw, StringComparison.OrdinalIgnoreCase);

        // 4) Progress order1 to Completed -> customer sees Delivered, canRate = true
        var detail1 = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{order1.Id}"))!;
        var v = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Confirmed, detail1.Order.RowVersion);
        using (var pay = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{order1.Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = v.Total, rowVersion = v.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
            v = (await pay.Content.ReadFromJsonAsync<OrderView>())!;
        }
        v = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Preparing, v.RowVersion);
        v = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Shipped, v.RowVersion);
        v = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Delivered, v.RowVersion);
        using (var comp = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{order1.Id}/complete",
            new { rowVersion = v.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, comp.StatusCode);

        var trackDelivered = (await guest.GetFromJsonAsync<TrackingView>($"/api/v1/track/{order1.TrackingToken}"))!;
        Assert.Equal(OrderStatus.Delivered, trackDelivered.Status);
        Assert.True(trackDelivered.CanRate);
        Assert.False(trackDelivered.DetailsHidden);

        // 5) Advance past 90-day tracking window -> detailsHidden = true, canRate = false, AND POST /rating MUST fail with 409 (P06-BUG-21)!
        env.Clock.Advance(TimeSpan.FromDays(TrackingRules.DetailsVisibleDays!.Value).Add(TimeSpan.FromMinutes(1)));
        var trackExpired = (await guest.GetFromJsonAsync<TrackingView>($"/api/v1/track/{order1.TrackingToken}"))!;
        Assert.True(trackExpired.DetailsHidden);
        Assert.False(trackExpired.CanRate);
        Assert.Empty(trackExpired.Items);
        Assert.Null(trackExpired.MaskedPhone);
        Assert.Null(trackExpired.Area);
        Assert.Equal(0m, trackExpired.Total);

        using var expiredRate = await TestSignIn.PostJsonAsync(guest, $"/api/v1/track/{order1.TrackingToken}/rating",
            new { score = 5, comment = "Late rating after 90 days" });
        Assert.Equal(HttpStatusCode.Conflict, expiredRate.StatusCode);
        Assert.Contains("no-store", expiredRate.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);

        await using (var db = env.Database.CreateRetailContext())
            Assert.Null((await db.Orders.AsNoTracking().SingleAsync(o => o.Id == order1.Id)).SatisfactionScore);

        // 6) Fresh order rated within window -> 200 OK + Cache-Control: no-store, second rating -> 409
        var adminAfter90Days = await env.SignedInAsync("p06-p5-admin@example.test");
        using var place2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery, null, "01099887766"));
        Assert.Equal(HttpStatusCode.OK, place2.StatusCode);
        var order2 = (await place2.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var detail2 = (await adminAfter90Days.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{order2.Id}"))!;
        var v2 = await MoveStatusAsync(adminAfter90Days, order2.Id, OrderStatus.Confirmed, detail2.Order.RowVersion);
        v2 = await MoveStatusAsync(adminAfter90Days, order2.Id, OrderStatus.Preparing, v2.RowVersion);
        await MoveStatusAsync(adminAfter90Days, order2.Id, OrderStatus.Delivered, v2.RowVersion);

        using var rateOk = await TestSignIn.PostJsonAsync(guest, $"/api/v1/track/{order2.TrackingToken}/rating",
            new { score = 5, comment = "Fast pickup" });
        Assert.Equal(HttpStatusCode.OK, rateOk.StatusCode);
        Assert.Contains("no-store", rateOk.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);
        var ratedView = (await rateOk.Content.ReadFromJsonAsync<TrackingView>())!;
        Assert.False(ratedView.CanRate);
        Assert.Equal(5, ratedView.SatisfactionScore);

        using var rateAgain = await TestSignIn.PostJsonAsync(guest, $"/api/v1/track/{order2.TrackingToken}/rating",
            new { score = 4, comment = "Second attempt" });
        Assert.Equal(HttpStatusCode.Conflict, rateAgain.StatusCode);
    }

    [Fact]
    public async Task P06_BUG_22_customer_timeline_includes_cancelled_for_customer_cancel_and_reservation_auto_release()
    {
        Guid customerId = Guid.Empty;
        await using var env = await Env.StartAsync(fixture, async db =>
        {
            customerId = await CustomerAdminTests.CustomerAsync(db, "p06-p5-cancel-cust", "01011223344");
        });
        var item = await env.Retail.PublishedItemAsync("P06 Timeline GPU", 3, 1800m);
        var customer = await env.SignedInAsync("p06-p5-cancel-cust@example.test");

        // Order A: customer cancels in New
        using var respA = await TestSignIn.PostJsonAsync(customer, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery,
                "p06-p5-cancel-cust@example.test", "01011223344"));
        Assert.Equal(HttpStatusCode.OK, respA.StatusCode);
        var orderA = (await respA.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        using var cancelA = await TestSignIn.PostJsonAsync(customer, $"/api/v1/orders/mine/{orderA.Id}/cancel",
            new { reason = "Changed my mind" });
        Assert.Equal(HttpStatusCode.OK, cancelA.StatusCode);
        var cancelledA = (await cancelA.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(OrderStatus.Cancelled, cancelledA.Status);
        Assert.Contains(cancelledA.Timeline, step => step.Status == OrderStatus.Cancelled);

        var trackA = (await env.NewAnon().GetFromJsonAsync<TrackingView>($"/api/v1/track/{orderA.TrackingToken}"))!;
        Assert.Equal(OrderStatus.Cancelled, trackA.Status);
        Assert.Contains(trackA.Timeline, step => step.Status == OrderStatus.Cancelled);

        // Order B: confirmed then auto-cancelled by ReservationExpiryJob
        using var respB = await TestSignIn.PostJsonAsync(customer, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery,
                "p06-p5-cancel-cust@example.test", "01011223344"));
        Assert.Equal(HttpStatusCode.OK, respB.StatusCode);
        var orderB = (await respB.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var detailB = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderB.Id}"))!;
        await MoveStatusAsync(env.Admin, orderB.Id, OrderStatus.Confirmed, detailB.Order.RowVersion);

        env.Clock.Advance(TimeSpan.FromHours(25));
        var expiryJob = env.Factory.Services.GetServices<IHostedService>().OfType<ReservationExpiryJob>().Single();
        await expiryJob.RunOnceAsync(CancellationToken.None);

        var customerAfterExpiry = await env.SignedInAsync("p06-p5-cancel-cust@example.test");
        var mineB = (await customerAfterExpiry.GetFromJsonAsync<CustomerOrderView>($"/api/v1/orders/mine/{orderB.Id}"))!;
        Assert.Equal(OrderStatus.Cancelled, mineB.Status);
        Assert.Contains(mineB.Timeline, step => step.Status == OrderStatus.Cancelled);

        var trackB = (await env.NewAnon().GetFromJsonAsync<TrackingView>($"/api/v1/track/{orderB.TrackingToken}"))!;
        Assert.Equal(OrderStatus.Cancelled, trackB.Status);
        Assert.Contains(trackB.Timeline, step => step.Status == OrderStatus.Cancelled);

        // Verify Cancelled emails for both customer cancel and auto-release
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);
        var mailA = Assert.Single(env.Mailbox.OrderUpdates, m => m.Reference == orderA.Reference && m.Stage == OrderEmailMessage.Cancelled);
        Assert.Equal("Changed my mind", mailA.CancellationReason);
        var mailB = Assert.Single(env.Mailbox.OrderUpdates, m => m.Reference == orderB.Reference && m.Stage == OrderEmailMessage.Cancelled);
        Assert.Equal("انتهت مدة حجز الطلب تلقائياً", mailB.CancellationReason);

        // Verify bell notifications include Cancelled for customerId
        using var notifResp = await customerAfterExpiry.GetAsync("/api/v1/account/notifications");
        Assert.Equal(HttpStatusCode.OK, notifResp.StatusCode);
        var notifRaw = await notifResp.Content.ReadAsStringAsync();
        Assert.Contains(orderA.Reference, notifRaw, StringComparison.Ordinal);
        Assert.Contains(orderB.Reference, notifRaw, StringComparison.Ordinal);
        Assert.NotEqual(Guid.Empty, customerId);
    }

    [Fact]
    public async Task Customer_ownership_view_as_and_staff_redaction_enforce_strict_data_boundaries()
    {
        Guid custAId = Guid.Empty;
        await using var env = await Env.StartAsync(fixture, async db =>
        {
            custAId = await CustomerAdminTests.CustomerAsync(db, "p06-cust-a", "01022223333");
            await CustomerAdminTests.CustomerAsync(db, "p06-cust-b", "01044445555");
            await AdminApiFactory.StaffAsync(db, "p06-orders-only@example.test", "Sales.ViewOrders");
            await AdminApiFactory.StaffAsync(db, "p06-orders-contact@example.test", "Sales.ViewOrders", "Sales.ViewCustomerContact");
            await AdminApiFactory.StaffAsync(db, "p06-orders-costs@example.test", "Sales.ViewOrders", "Inventory.ViewCosts");
            await AdminApiFactory.StaffAsync(db, "p06-orders-serials@example.test", "Sales.ViewOrders", "Inventory.ViewSerials");
        });

        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 Boundary GPU", "New", 2, 1100m, 2200m,
            SerialNumbers: ["SN-P06-P5-01", "SN-P06-P5-02"]));
        await env.Retail.PublishAsync(item);

        var custA = await env.SignedInAsync("p06-cust-a@example.test");
        var custB = await env.SignedInAsync("p06-cust-b@example.test");
        var guest = env.NewAnon();

        // Customer A places delivery order and it is delivered (so invoice exists too)
        using var placeA = await TestSignIn.PostJsonAsync(custA, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Delivery, OrderPaymentMethod.CashOnDelivery,
                "p06-cust-a@example.test", "01022223333", name: "Customer Alpha"));
        Assert.Equal(HttpStatusCode.OK, placeA.StatusCode);
        var orderA = (await placeA.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Guest places an order
        using var placeGuest = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery,
                "guest-only@example.test", "01066667777", name: "Guest Person"));
        Assert.Equal(HttpStatusCode.OK, placeGuest.StatusCode);
        var guestOrder = (await placeGuest.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Deliver orderA so components/serials/invoice exist
        var detailA = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderA.Id}"))!;
        var v = await MoveStatusAsync(env.Admin, orderA.Id, OrderStatus.Confirmed, detailA.Order.RowVersion);
        v = await MoveStatusAsync(env.Admin, orderA.Id, OrderStatus.Preparing, v.RowVersion);
        v = await MoveStatusAsync(env.Admin, orderA.Id, OrderStatus.Shipped, v.RowVersion);
        await MoveStatusAsync(env.Admin, orderA.Id, OrderStatus.Delivered, v.RowVersion);

        // 1) Customer ownership isolation
        var listB = (await custB.GetFromJsonAsync<List<CustomerOrderView>>("/api/v1/orders/mine"))!;
        Assert.Empty(listB);
        Assert.Equal(HttpStatusCode.NotFound, (await custB.GetAsync($"/api/v1/orders/mine/{orderA.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TestSignIn.PostJsonAsync(custB, $"/api/v1/orders/mine/{orderA.Id}/cancel", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await custB.GetAsync($"/api/v1/orders/mine/{guestOrder.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TestSignIn.PostJsonAsync(custB, $"/api/v1/orders/mine/{guestOrder.Id}/cancel", new { })).StatusCode);

        // Customer A own order has no-store and hides internal fields
        using var ownResp = await custA.GetAsync($"/api/v1/orders/mine/{orderA.Id}");
        Assert.Equal(HttpStatusCode.OK, ownResp.StatusCode);
        Assert.Contains("no-store", ownResp.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);
        var ownRaw = await ownResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("costAmount", ownRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("netProfit", ownRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("isBlacklisted", ownRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("SN-P06-P5-01", ownRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("SN-P06-P5-02", ownRaw, StringComparison.Ordinal);

        // 2) ViewAs strips TrackingToken & Invoice AccessToken
        using var viewAsResp = await env.Admin.GetAsync($"/api/v1/admin/customers/{custAId}/view-as");
        Assert.Equal(HttpStatusCode.OK, viewAsResp.StatusCode);
        Assert.Contains("no-store", viewAsResp.Headers.CacheControl?.ToString() ?? "", StringComparison.OrdinalIgnoreCase);
        var viewAsRaw = await viewAsResp.Content.ReadAsStringAsync();
        var viewAs = JsonSerializer.Deserialize<CustomerViewAs>(viewAsRaw, JsonSerializerOptions.Web)!;
        var vaOrder = Assert.Single(viewAs.Orders);
        Assert.Equal(orderA.Id, vaOrder.Id);
        Assert.Equal("", vaOrder.TrackingToken);
        var vaInvoice = Assert.Single(viewAs.Invoices);
        Assert.Equal("", vaInvoice.AccessToken);
        Assert.DoesNotContain(orderA.TrackingToken, viewAsRaw, StringComparison.Ordinal);

        // 3) Staff redaction matrix across 4 custom roles
        var ordersOnly = await env.SignedInAsync("p06-orders-only@example.test");
        var ordersContact = await env.SignedInAsync("p06-orders-contact@example.test");
        var ordersCosts = await env.SignedInAsync("p06-orders-costs@example.test");
        var ordersSerials = await env.SignedInAsync("p06-orders-serials@example.test");

        var dOnly = (await ordersOnly.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderA.Id}"))!;
        Assert.Equal("", dOnly.Order.TrackingToken);
        Assert.Null(dOnly.Order.CustomerEmail);
        Assert.Null(dOnly.Order.Address);
        Assert.DoesNotContain("01022223333", dOnly.Order.PhoneNumber);
        Assert.Equal(0m, dOnly.Order.Items.Single().NetProfit);
        Assert.Equal(0m, dOnly.Order.Items.Single().Components.Single().CostAmount);
        Assert.Null(dOnly.Units.Single().SerialNumber);
        Assert.Equal(UnitSerialState.Redacted, dOnly.Units.Single().SerialState);

        var dContact = (await ordersContact.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderA.Id}"))!;
        Assert.Equal(orderA.TrackingToken, dContact.Order.TrackingToken);
        Assert.Equal("p06-cust-a@example.test", dContact.Order.CustomerEmail);
        Assert.Equal("01022223333", dContact.Order.PhoneNumber);
        Assert.NotNull(dContact.Order.Address);
        Assert.Equal(0m, dContact.Order.Items.Single().Components.Single().CostAmount);
        Assert.Null(dContact.Units.Single().SerialNumber);

        var dCosts = (await ordersCosts.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderA.Id}"))!;
        Assert.Equal("", dCosts.Order.TrackingToken);
        Assert.Null(dCosts.Order.CustomerEmail);
        Assert.Equal(1100m, dCosts.Order.Items.Single().Components.Single().CostAmount);
        Assert.True(dCosts.Order.Items.Single().NetProfit > 0m);
        Assert.Null(dCosts.Units.Single().SerialNumber);

        var dSerials = (await ordersSerials.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderA.Id}"))!;
        Assert.Equal("", dSerials.Order.TrackingToken);
        Assert.Null(dSerials.Order.CustomerEmail);
        Assert.Equal(0m, dSerials.Order.Items.Single().Components.Single().CostAmount);
        Assert.Contains(dSerials.Units.Single().SerialNumber, new[] { "SN-P06-P5-01", "SN-P06-P5-02" });
        Assert.Equal(UnitSerialState.Present, dSerials.Units.Single().SerialState);
    }

    [Fact]
    public async Task P06_BUG_25_order_emails_totals_timing_silence_rules_and_outbox_retry_to_dead_letter()
    {
        await using var env = await Env.StartAsync(fixture, useControllableEmail: true);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 Email GPU", "New", 5, 500m, 1000m,
            WarrantyLabel: "ضمان المحل", WarrantyMonths: 12));
        await env.Retail.PublishAsync(item);

        // Active offer: 1000 -> 900 (offer discount = 100) + stackable coupon SAVE50 (50) + delivery fee 75 => subtotal 850, total 925
        using (var scope = env.Factory.Services.CreateScope())
        {
            var offers = scope.ServiceProvider.GetRequiredService<OfferService>();
            var off = await offers.CreateAsync(new OfferInput(
                "عرض البريد", "Email Offer", null, null,
                env.Clock.GetUtcNow().AddMinutes(-5), env.Clock.GetUtcNow().AddHours(6),
                Priority: 1,
                Items: [new OfferItemInput(item.Id, 900m, OfferItemKind.StockItem, OfferDiscountType.FixedPrice, 900m)]));
            await offers.SetPublishedAsync(off.Id, true, off.RowVersion);
        }
        await env.Retail.Coupons.CreateAsync(new CouponInput(
            "SAVE50", "P06 Email Coupon", CouponDiscountKind.Amount, 50m,
            IsActive: true, AllowWithOffers: true));

        var guest = env.NewAnon();

        // 1) Place delivery order with idempotency retry -> 1 Received email + 1 AdminOrderAlert (NO duplicates)
        var reqPayload = CheckoutPayload(item.Code, OrderFulfillment.Delivery, OrderPaymentMethod.InstaPay,
            "email-buyer@example.test", "01055551111", couponCode: "SAVE50", idempotencyKey: "p06-p5-email-order-1");
        using var r1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", reqPayload);
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        var order1 = (await r1.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        using var r1Retry = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", reqPayload);
        Assert.Equal(HttpStatusCode.OK, r1Retry.StatusCode);

        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);

        // P06-BUG-25: verify SummaryOf arithmetic (Lines sum == Pre-Coupon Subtotal == 900; 900 - 50 + 75 == 925)
        var receivedMail = Assert.Single(env.Mailbox.OrderUpdates, m => m.Reference == order1.Reference && m.Stage == OrderEmailMessage.Received);
        Assert.Single(env.Mailbox.AdminOrderAlerts, m => m.Reference == order1.Reference);
        Assert.Equal("Transfer to instapay@mas", receivedMail.PaymentInstructions);
        Assert.NotNull(receivedMail.Summary);
        var line = Assert.Single(receivedMail.Summary!.Lines);
        Assert.Equal(900m, line.LineTotal);
        Assert.Equal(900m, receivedMail.Summary.Subtotal);
        Assert.Equal(50m, receivedMail.Summary.CouponDiscount);
        Assert.Equal(75m, receivedMail.Summary.DeliveryFee);
        Assert.Equal(925m, receivedMail.Summary.Total);
        Assert.Equal(receivedMail.Summary.Total,
            receivedMail.Summary.Subtotal - receivedMail.Summary.CouponDiscount + receivedMail.Summary.DeliveryFee);

        // Verify EmailLayout renders consistent numbers in both Arabic and English
        var renderedAr = EmailLayout.Order(receivedMail with { Language = "ar" });
        Assert.Contains("900 ج.م", renderedAr.Text);
        Assert.Contains("-50 ج.م", renderedAr.Text);
        Assert.Contains("75 ج.م", renderedAr.Text);
        Assert.Contains("925 ج.م", renderedAr.Text);
        var renderedEn = EmailLayout.Order(receivedMail with { Language = "en" });
        Assert.Contains("900 EGP", renderedEn.Text);
        Assert.Contains("-50 EGP", renderedEn.Text);
        Assert.Contains("75 EGP", renderedEn.Text);
        Assert.Contains("925 EGP", renderedEn.Text);

        // 2) Full Delivery lifecycle email timing + repeat silence + warranty flag + Completed silence
        var d1 = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{order1.Id}"))!;
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        var v1 = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Confirmed, d1.Order.RowVersion);
        // Repeat Confirmed with current RowVersion -> 200 OK, NO second Confirmed email
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        v1 = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Confirmed, v1.RowVersion);
        // Preparing for Delivery -> NO ReadyForPickup email
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        v1 = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Preparing, v1.RowVersion);
        // Set courier/waybill then Shipped -> 1 Shipped email with courier/waybill
        using (var shipMeta = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"/api/v1/admin/retail/orders/{order1.Id}/shipping",
            new { courierName = "Aramex", waybillNumber = "AWB-9901", rowVersion = v1.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, shipMeta.StatusCode);
            v1 = (await shipMeta.Content.ReadFromJsonAsync<OrderView>())!;
        }
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        v1 = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Shipped, v1.RowVersion);
        // Mark unreachable -> 1 Unreachable email
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        using (var unreach = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{order1.Id}/unreachable",
            new { note = "No answer", rowVersion = v1.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, unreach.StatusCode);
            v1 = (await unreach.Content.ReadFromJsonAsync<OrderView>())!;
        }
        // Pay full + Deliver with WarrantyEnabled = true -> 1 Invoiced email with WarrantyLookupUrl
        await WarrantySwitch.SetAsync(env.Factory.Services, true, env.AdminId);
        using (var pay = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{order1.Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = v1.Total, rowVersion = v1.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
            v1 = (await pay.Content.ReadFromJsonAsync<OrderView>())!;
        }
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        v1 = await MoveStatusAsync(env.Admin, order1.Id, OrderStatus.Delivered, v1.RowVersion);
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);

        var countBeforeComplete = env.Mailbox.OrderUpdates.Count(m => m.Reference == order1.Reference);
        using (var complete = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{order1.Id}/complete",
            new { rowVersion = v1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, complete.StatusCode);
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);

        var order1Mails = env.Mailbox.OrderUpdates.Where(m => m.Reference == order1.Reference).ToList();
        Assert.Equal(countBeforeComplete, order1Mails.Count); // ZERO email on Completed
        Assert.Equal(
            [OrderEmailMessage.Received, OrderEmailMessage.Confirmed, OrderEmailMessage.Shipped, OrderEmailMessage.Unreachable, OrderEmailMessage.Invoiced],
            order1Mails.Select(m => m.Stage).ToList());
        var shippedMail = order1Mails.Single(m => m.Stage == OrderEmailMessage.Shipped);
        Assert.Equal("Aramex", shippedMail.CourierName);
        Assert.Equal("AWB-9901", shippedMail.WaybillNumber);
        var invoicedMail = order1Mails.Single(m => m.Stage == OrderEmailMessage.Invoiced);
        Assert.True(invoicedMail.WarrantyEnabled);
        var warrantyBase = env.Factory.Services.GetRequiredService<OrderLinks>().WarrantyLookupBase;
        Assert.Equal(warrantyBase.GetLeftPart(UriPartial.Path), invoicedMail.WarrantyLookupUrl);
        Assert.False(string.IsNullOrWhiteSpace(invoicedMail.InvoiceNumber));

        // 3) Pickup order -> Preparing sends ReadyForPickup; Delivered with WarrantyEnabled = false omits WarrantyLookupUrl
        await WarrantySwitch.SetAsync(env.Factory.Services, false, env.AdminId);
        using var rPickup = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery,
                "pickup-buyer@example.test", "01055552222"));
        Assert.Equal(HttpStatusCode.OK, rPickup.StatusCode);
        var pickupOrder = (await rPickup.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var dPickup = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{pickupOrder.Id}"))!;
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        var vp = await MoveStatusAsync(env.Admin, pickupOrder.Id, OrderStatus.Confirmed, dPickup.Order.RowVersion);
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        vp = await MoveStatusAsync(env.Admin, pickupOrder.Id, OrderStatus.Preparing, vp.RowVersion);
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        await MoveStatusAsync(env.Admin, pickupOrder.Id, OrderStatus.Delivered, vp.RowVersion);
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);

        var pickupMails = env.Mailbox.OrderUpdates.Where(m => m.Reference == pickupOrder.Reference).ToList();
        Assert.Equal(
            [OrderEmailMessage.Received, OrderEmailMessage.Confirmed, OrderEmailMessage.ReadyForPickup, OrderEmailMessage.Invoiced],
            pickupMails.Select(m => m.Stage).ToList());
        var pickupInvoiced = pickupMails.Single(m => m.Stage == OrderEmailMessage.Invoiced);
        Assert.False(pickupInvoiced.WarrantyEnabled);
        Assert.Null(pickupInvoiced.WarrantyLookupUrl);

        // 4) No CustomerEmail + StoreInfo.Email = no-reply@ -> 0 customer emails AND 0 admin alerts; with real ops@ -> 0 customer emails, 1 admin alert
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.StoreInfo with { Email = "no-reply@mohamedalistore.test" }, cur.RowVersion, env.AdminId);
        }
        using var rNoMail1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery, null, "01055553333"));
        Assert.Equal(HttpStatusCode.OK, rNoMail1.StatusCode);
        var noMail1 = (await rNoMail1.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);
        Assert.DoesNotContain(env.Mailbox.OrderUpdates, m => m.Reference == noMail1.Reference);
        Assert.DoesNotContain(env.Mailbox.AdminOrderAlerts, m => m.Reference == noMail1.Reference);

        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.StoreInfo with { Email = "ops@mohamedalistore.test" }, cur.RowVersion, env.AdminId);
        }
        using var rNoMail2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery, null, "01055554444"));
        Assert.Equal(HttpStatusCode.OK, rNoMail2.StatusCode);
        var noMail2 = (await rNoMail2.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);
        Assert.DoesNotContain(env.Mailbox.OrderUpdates, m => m.Reference == noMail2.Reference);
        Assert.Single(env.Mailbox.AdminOrderAlerts, m => m.Reference == noMail2.Reference);

        // 5) Outbox failure -> exponential backoff retry -> recovery, AND 5 consecutive failures -> DeadLetter (ZERO real SMTP)
        var processor = env.Factory.Services.GetServices<IHostedService>().OfType<IdentityEmailOutboxProcessor>().Single();
        env.ControllableEmail!.FailOrderUpdates = true;
        using var rFlaky = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            CheckoutPayload(item.Code, OrderFulfillment.Pickup, OrderPaymentMethod.CashOnDelivery,
                "flaky-buyer@example.test", "01055556666"));
        Assert.Equal(HttpStatusCode.OK, rFlaky.StatusCode);
        var flakyOrder = (await rFlaky.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // First attempt fails -> status Failed, Attempts = 1, NextAttemptAtUtc = now + 2m
        var failStart = env.Clock.GetUtcNow();
        await processor.ProcessDueAsync(CancellationToken.None);
        Assert.DoesNotContain(env.Mailbox.OrderUpdates, m => m.Reference == flakyOrder.Reference);
        Guid receivedOutboxId;
        await using (var idDb = env.Database.CreateIdentityContext())
        {
            var row = await idDb.EmailOutbox.AsNoTracking()
                .Where(x => x.Kind == IdentityEmailOutboxWriter.OrderUpdateKind && x.Status == IdentityEmailOutboxStatus.Failed)
                .SingleAsync();
            receivedOutboxId = row.Id;
            Assert.Equal(1, row.Attempts);
            Assert.Equal(failStart.AddMinutes(2), row.NextAttemptAtUtc);
            Assert.NotEmpty(row.ProtectedPayload);
        }
        // Not due yet
        Assert.Equal(0, await processor.ProcessDueAsync(CancellationToken.None));

        // Advance past 2m backoff & recover provider -> succeeds once, wipes encrypted payload
        env.Clock.Advance(TimeSpan.FromMinutes(3));
        env.ControllableEmail.FailOrderUpdates = false;
        Assert.Equal(1, await processor.ProcessDueAsync(CancellationToken.None));
        Assert.Single(env.Mailbox.OrderUpdates, m => m.Reference == flakyOrder.Reference && m.Stage == OrderEmailMessage.Received);
        await using (var idDb = env.Database.CreateIdentityContext())
        {
            var row = await idDb.EmailOutbox.AsNoTracking().SingleAsync(x => x.Id == receivedOutboxId);
            Assert.Equal(IdentityEmailOutboxStatus.Sent, row.Status);
            Assert.Empty(row.ProtectedPayload);
        }

        // Now confirm flakyOrder while SMTP fails permanently -> 5 attempts move it to DeadLetter
        env.ControllableEmail.FailOrderUpdates = true;
        var dFlaky = (await env.Admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{flakyOrder.Id}"))!;
        await MoveStatusAsync(env.Admin, flakyOrder.Id, OrderStatus.Confirmed, dFlaky.Order.RowVersion);

        Guid deadLetterId;
        await using (var idDb = env.Database.CreateIdentityContext())
            deadLetterId = await idDb.EmailOutbox.AsNoTracking()
                .Where(x => x.Kind == IdentityEmailOutboxWriter.OrderUpdateKind && x.Status == IdentityEmailOutboxStatus.Pending)
                .Select(x => x.Id)
                .SingleAsync();

        for (var attempt = 1; attempt <= 5; attempt++)
        {
            if (attempt > 1) env.Clock.Advance(TimeSpan.FromHours(2));
            Assert.Equal(1, await processor.ProcessDueAsync(CancellationToken.None));
        }
        await using (var idDb = env.Database.CreateIdentityContext())
        {
            var row = await idDb.EmailOutbox.AsNoTracking().SingleAsync(x => x.Id == deadLetterId);
            Assert.Equal(IdentityEmailOutboxStatus.DeadLetter, row.Status);
            Assert.Equal(5, row.Attempts);
            Assert.Equal(nameof(InvalidOperationException), row.LastErrorCode);
        }
        env.Clock.Advance(TimeSpan.FromDays(1));
        Assert.Equal(0, await processor.ProcessDueAsync(CancellationToken.None));
    }
}
