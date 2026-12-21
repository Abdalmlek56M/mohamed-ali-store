using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

public sealed class Phase10RequestRulesTests
{
    [Theory]
    [InlineData(" support ", CustomerRequestType.Support, true)]
    [InlineData(" complaint ", CustomerRequestType.Complaint, false)]
    [InlineData(" suggestion ", CustomerRequestType.Suggestion, false)]
    public void Feedback_types_preserve_their_message_and_subject_and_only_problem_reports_accept_photos(
        string enteredType, string storedType, bool takesPhotos)
    {
        var form = new CustomerRequestSubmission(enteredType, "Ahmed", "01012345678", null, null, null,
            " Website ", " The product page would not load. ", null, null, null, null, null, null, null);
        var today = new DateOnly(2026, 12, 20);

        var draft = CustomerRequestRules.CheckSubmission(form, today);

        Assert.Equal((storedType, "Website", "The product page would not load."), (draft.Type, draft.Subject, draft.Message));
        Assert.Equal(takesPhotos, RequestPhotoRules.AcceptsPhotos(storedType));
        Assert.True(CustomerRequestRules.ReplyAllowed(storedType));
        Assert.False(CustomerRequestRules.ServiceOffer(enteredType));
        Assert.Equal(400, Assert.Throws<StorefrontException>(() =>
            CustomerRequestRules.CheckSubmission(form with { Message = " short " }, today)).StatusCode);
    }

    [Theory]
    [InlineData(CustomerRequestType.Complaint)]
    [InlineData(CustomerRequestType.Suggestion)]
    public void An_old_token_cannot_attach_images_to_an_ineligible_request_type(string type)
    {
        var now = new DateTimeOffset(2026, 12, 20, 10, 0, 0, TimeSpan.Zero);
        var request = new CustomerRequest
        {
            Code = "REQ-0001", Type = type, Status = CustomerRequestStatus.New, Name = "Ahmed", Phone = "01012345678",
            PhotoTokenExpiresAtUtc = now.AddMinutes(1)
        };

        Assert.Equal(404, Assert.Throws<StorefrontException>(() => RequestPhotoRules.EnsureCanAdd(request, now)).StatusCode);
    }
}

[Trait("Category", "RequiresDocker")]
public sealed class Phase10RequestTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string Public = "/api/v1/requests";
    private const string Admin = "/api/v1/admin/requests";
    private const string Mine = "/api/v1/account/requests";
    private const string Bell = "/api/v1/account/notifications";
    private const string Staff = "request-staff@example.test";
    private const string Customer = "request-customer@example.test";
    private const string Other = "other-customer@example.test";

    [Fact]
    public async Task Three_feedback_types_keep_distinct_inbox_filters_and_references_alongside_legacy_contacts()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, Staff, "Requests.View");
        await using (var db = database.CreateStorefrontContext())
        {
            var now = new DateTimeOffset(2026, 11, 13, 10, 0, 0, TimeSpan.Zero);
            db.CustomerRequests.Add(new CustomerRequest
            {
                Id = Guid.NewGuid(), Code = "REQ-9000", Type = CustomerRequestType.Contact, Status = CustomerRequestStatus.New,
                Name = "Legacy Contact", Phone = string.Empty, CreatedAtUtc = now, UpdatedAtUtc = now
            });
            await db.SaveChangesAsync();
        }
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var guest = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var viewer = await AdminApiFactory.SignedInAsync(factory, Staff);
        var support = await SubmitAsync(guest, CustomerRequestType.Support);
        var complaint = await SubmitAsync(guest, CustomerRequestType.Complaint);
        var suggestion = await SubmitAsync(guest, CustomerRequestType.Suggestion);
        var contact = new CustomerRequestReceipt("REQ-9000");

        Assert.NotNull(support.PhotoUploadToken);
        Assert.Null(complaint.PhotoUploadToken);
        Assert.Null(suggestion.PhotoUploadToken);
        Assert.Equal(4, new[] { support.Code, complaint.Code, suggestion.Code, contact.Code }.Distinct().Count());

        foreach (var (type, receipt) in new[] { ("Support", support), ("Complaint", complaint), ("Suggestion", suggestion), ("Contact", contact) })
        {
            var page = await viewer.GetFromJsonAsync<CustomerRequestPage>($"{Admin}?type={type}&status=New");
            var row = Assert.Single(page!.Items);
            Assert.Equal((type, receipt.Code, 1), (row.Type, row.Code, page.NewByType[type]));
            var byReference = await viewer.GetFromJsonAsync<CustomerRequestPage>($"{Admin}?q={receipt.Code!.ToLowerInvariant()}");
            Assert.Equal(row, Assert.Single(byReference!.Items));
        }

        var supportRow = (await viewer.GetFromJsonAsync<CustomerRequestPage>($"{Admin}?q={support.Code}"))!.Items.Single();
        using var guestInbox = await guest.GetAsync($"{Admin}?q={support.Code}");
        using var guestPhotos = await guest.GetAsync($"{Admin}/{supportRow.Id}/photos/0");
        using var publicReference = await guest.GetAsync($"{Public}/{support.Code}");
        using var guestAccount = await guest.GetAsync(Mine);
        using var deniedReply = await TestSignIn.PostJsonAsync(viewer, $"{Admin}/{supportRow.Id}/reply", new { reply = "Response", rowVersion = 1 });
        Assert.Equal(HttpStatusCode.Unauthorized, guestInbox.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, guestPhotos.StatusCode);
        // The fallback policy authenticates even unmapped routes. A reference is never a public lookup token.
        Assert.Equal(HttpStatusCode.Unauthorized, publicReference.StatusCode);
        using var authenticatedReference = await viewer.GetAsync($"{Public}/{support.Code}");
        Assert.Equal(HttpStatusCode.NotFound, authenticatedReference.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, guestAccount.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, deniedReply.StatusCode);
    }

    [Theory]
    [InlineData(CustomerRequestType.Support, true)]
    [InlineData(CustomerRequestType.Sell, true)]
    [InlineData(CustomerRequestType.TradeIn, true)]
    [InlineData(CustomerRequestType.Complaint, false)]
    [InlineData(CustomerRequestType.NotifyMe, false)]
    public async Task Guest_retry_reuses_only_a_receipt_from_that_browser(string type, bool takesPhotos)
    {
        var database = await fixture.CreateDatabaseAsync();
        var staffId = await AdminApiFactory.StaffAsync(database, Staff, "System.StoreSettings");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        await ServicesSwitch.SetAsync(factory.Services, true, staffId);
        using var firstBrowser = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var secondBrowser = factory.CreatePreflightedClient(new() { HandleCookies = true });

        var first = await SubmitAsync(firstBrowser, type);
        var other = await SubmitAsync(secondBrowser, type);
        var retry = await SubmitAsync(firstBrowser, type);

        Assert.NotEqual(first.Code, other.Code);
        Assert.Equal(first.Code, retry.Code);
        Assert.Equal(takesPhotos, retry.PhotoUploadToken is not null);
        if (takesPhotos) Assert.NotEqual(first.PhotoUploadToken, retry.PhotoUploadToken);
        await using var db = database.CreateStorefrontContext();
        Assert.Equal(2, await db.CustomerRequests.CountAsync());
    }

    [Fact]
    public async Task Accounts_and_guests_cannot_reuse_each_others_requests_even_after_signing_in_on_the_same_browser()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, Customer);
        await AdminApiFactory.StaffAsync(database, Other);
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var customer = factory.CreatePreflightedClient(new() { HandleCookies = true });
        using var other = await AdminApiFactory.SignedInAsync(factory, Other);
        var guest = await SubmitAsync(customer, CustomerRequestType.Support);
        await TestSignIn.SignInAsync(customer, factory.Services, Customer);

        var owned = await SubmitAsync(customer, CustomerRequestType.Support);
        var separate = await SubmitAsync(other, CustomerRequestType.Support);
        var retry = await SubmitAsync(customer, CustomerRequestType.Support);
        using var secondBrowser = factory.CreatePreflightedClient(new() { HandleCookies = true });
        var separateGuest = await SubmitAsync(secondBrowser, CustomerRequestType.Support);

        Assert.Equal(4, new[] { guest.Code, owned.Code, separate.Code, separateGuest.Code }.Distinct().Count());
        Assert.Equal(owned.Code, retry.Code);
        Assert.Equal(owned.Code, Assert.Single((await customer.GetFromJsonAsync<MyRequestView[]>(Mine))!).Code);
        Assert.Equal(separate.Code, Assert.Single((await other.GetFromJsonAsync<MyRequestView[]>(Mine))!).Code);
    }

    [Fact]
    public async Task The_same_customers_changed_subject_or_item_reference_creates_a_separate_request()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, Customer);
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var customer = await AdminApiFactory.SignedInAsync(factory, Customer);

        var first = await SubmitAsync(customer, CustomerRequestType.Support, "Website", "ORDER-1001");
        var same = await SubmitAsync(customer, " support ", "  Website  ", "  ORDER-1001  ");
        var newSubject = await SubmitAsync(customer, CustomerRequestType.Support, "Checkout", "ORDER-1001");
        var newReference = await SubmitAsync(customer, CustomerRequestType.Support, "Website", "ORDER-1002");

        Assert.Equal(first.Code, same.Code);
        Assert.Equal(3, new[] { first.Code, newSubject.Code, newReference.Code }.Distinct().Count());
        await using var db = database.CreateStorefrontContext();
        var stored = await db.CustomerRequests.OrderBy(request => request.Code).ToListAsync();
        Assert.Equal(new (string?, string?)[] { ("Website", "ORDER-1001"), ("Checkout", "ORDER-1001"), ("Website", "ORDER-1002") },
            stored.Select(item => (item.Subject, item.ItemCode)));
    }

    [Fact]
    public async Task Reply_and_bell_roll_back_together_and_retrying_the_saved_version_does_not_duplicate_the_bell()
    {
        var database = await fixture.CreateDatabaseAsync();
        var account = await AdminApiFactory.StaffAsync(database, Customer);
        await AdminApiFactory.StaffAsync(database, Staff, "Requests.View", "Requests.Manage");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var customer = await AdminApiFactory.SignedInAsync(factory, Customer);
        using var manager = await AdminApiFactory.SignedInAsync(factory, Staff);
        var receipt = await SubmitAsync(customer, CustomerRequestType.Complaint);
        await using var db = database.CreateStorefrontContext();
        var request = await db.CustomerRequests.AsNoTracking().SingleAsync(item => item.Code == receipt.Code);
        var replyUrl = $"{Admin}/{request.Id}/reply";
        const string reply = "We are checking the reported issue.";
        var body = new { reply, rowVersion = request.RowVersion };
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE customer_notifications ADD CONSTRAINT phase10_reject_reply_notice CHECK (kind <> 'RequestReply')
            """);

        using var failed = await TestSignIn.PostJsonAsync(manager, replyUrl, body);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        var afterFailure = await db.CustomerRequests.AsNoTracking().SingleAsync(item => item.Id == request.Id);
        Assert.Null(afterFailure.Reply);
        Assert.Null(afterFailure.RepliedAtUtc);
        Assert.Equal((CustomerRequestStatus.New, request.RowVersion, request.UpdatedAtUtc),
            (afterFailure.Status, afterFailure.RowVersion, afterFailure.UpdatedAtUtc));
        Assert.Empty(await db.CustomerNotifications.ToListAsync());

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE customer_notifications DROP CONSTRAINT phase10_reject_reply_notice");
        using var saved = await TestSignIn.PostJsonAsync(manager, replyUrl, body);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var answered = (await saved.Content.ReadFromJsonAsync<CustomerRequestView>())!;
        Assert.Equal((reply, CustomerRequestStatus.Following, request.RowVersion + 1), (answered.Reply, answered.Status, answered.RowVersion));

        using var replay = await TestSignIn.PostJsonAsync(manager, replyUrl, body);
        Assert.Equal(HttpStatusCode.Conflict, replay.StatusCode);
        var notification = Assert.Single(await db.CustomerNotifications.AsNoTracking().ToListAsync());
        Assert.Equal((account, CustomerNotificationKind.RequestReply, receipt.Code),
            (notification.UserAccountId, notification.Kind, notification.Target));
        var bell = (await customer.GetFromJsonAsync<CustomerNotificationFeed>(Bell))!;
        Assert.Equal(notification.Id, Assert.Single(bell.Items).Id);
        Assert.Equal(1, bell.UnreadCount);
        var mine = Assert.Single((await customer.GetFromJsonAsync<MyRequestView[]>(Mine))!);
        Assert.Equal(reply, mine.Reply);
        Assert.Equal(mine.RepliedAtUtc, notification.CreatedAtUtc);
    }

    private static async Task<CustomerRequestReceipt> SubmitAsync(HttpClient client, string type, string subject = "Website", string? itemCode = null)
    {
        using var response = await TestSignIn.PostJsonAsync(client, Public, new
        {
            type, name = "Ahmed", phone = "01012345678", subject, itemCode,
            message = "The product page would not load.", modelName = "Test GPU"
        });
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore == true);
        var receipt = (await response.Content.ReadFromJsonAsync<CustomerRequestReceipt>())!;
        Assert.StartsWith("REQ-", receipt.Code);
        return receipt;
    }
}
