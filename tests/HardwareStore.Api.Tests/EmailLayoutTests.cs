using System.Net.Mail;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>The branded email layout: encoded values, the code box, safe links and a text + HTML part for every message.</summary>
public sealed class EmailLayoutTests
{
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse("2026-11-20T10:00:00Z");
    private static readonly SmtpEmailOptions Options = new()
    {
        FromAddress = "no-reply@mohamedalistore.com",
        FromName = "Mohamed Ali"
    };

    [Fact]
    public void The_code_email_has_the_code_in_rtl_html_and_plain_text()
    {
        var content = EmailLayout.Code(
            new EmailCodeMessage("to@example.com", "سارة", "123456", Now.AddMinutes(10), EmailCodePurpose.SignIn), Now);

        Assert.Contains("123456", content.Subject);
        Assert.Contains("123456", content.Text);
        Assert.Contains("123456", content.Html);
        Assert.Contains("dir=\"rtl\"", content.Html);
        Assert.Contains("dir=\"ltr\"", content.Html);
        Assert.Contains("صالح لمدة 10 دقائق", content.Html);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("sara@example.com")]
    public void The_greeting_never_shows_an_email_address_or_an_empty_name(string? name)
    {
        Assert.Equal("مرحباً بك،", EmailLayout.Greeting(name));
        Assert.Equal("Hello,", EmailLayout.Greeting(name, EmailLayout.EmailLanguage.English));
    }

    [Fact]
    public void The_greeting_uses_a_real_saved_name()
    {
        Assert.Equal("مرحباً سارة،", EmailLayout.Greeting("سارة"));
        Assert.Equal("Hello Sara,", EmailLayout.Greeting("Sara", EmailLayout.EmailLanguage.English));
    }

    [Fact]
    public void The_code_email_without_a_name_greets_neutrally_and_keeps_every_block_rtl_except_the_code()
    {
        var content = EmailLayout.Code(
            new EmailCodeMessage("sara@example.com", "sara@example.com", "123456", Now.AddMinutes(10), EmailCodePurpose.SignIn), Now);

        Assert.Contains("مرحباً بك،", content.Html);
        Assert.DoesNotContain("sara@example.com", content.Html);
        Assert.Contains("<html dir=\"rtl\" lang=\"ar\">", content.Html);
        Assert.Contains("direction:rtl;text-align:right;", content.Html);
        Assert.Equal("rtl", EmailLayout.Direction(EmailLayout.EmailLanguage.Arabic));
        Assert.Equal("ltr", EmailLayout.Direction(EmailLayout.EmailLanguage.English));
        Assert.Contains("<div dir=\"ltr\" class=\"mas-code\" style=\"display:block;direction:ltr;text-align:center;", content.Html);
    }

    [Fact]
    public void The_header_is_a_text_wordmark_with_a_brand_blue_strip_and_no_images()
    {
        var content = EmailLayout.Code(
            new EmailCodeMessage("to@example.com", "سارة", "123456", Now.AddMinutes(10), EmailCodePurpose.SignIn), Now);

        Assert.Contains("Mohamed Ali", content.Html);
        Assert.Contains("Computer Store", content.Html);
        Assert.Contains("background:#0A74E0;height:4px", content.Html);
        Assert.DoesNotContain("<img", content.Html);
    }

    [Theory]
    [InlineData(1, "صالح لمدة دقيقة واحدة")]
    [InlineData(15, "صالح لمدة 15 دقيقة")]
    public void The_code_validity_uses_the_right_arabic_count(int minutes, string expected)
    {
        var content = EmailLayout.Code(
            new EmailCodeMessage("to@example.com", "سارة", "123456", Now.AddMinutes(minutes), EmailCodePurpose.StepUp), Now);

        Assert.Contains(expected, content.Text);
    }

    [Fact]
    public void The_layout_encodes_untrusted_values()
    {
        var content = EmailLayout.NewDevice(new NewDeviceSignInMessage(
            "to@example.com", "<script>alert(1)</script>", "لابتوب <b>", "متصفح & جديد", Now));

        Assert.DoesNotContain("<script>", content.Html);
        Assert.Contains("&lt;script&gt;", content.Html);
        Assert.Contains("&amp;", content.Html);
        Assert.Contains("<script>", content.Text);
    }

    [Fact]
    public void Link_emails_use_only_safe_urls()
    {
        var bad = EmailLayout.BackInStock(new BackInStockEmailMessage(
            "to@example.com", "سارة", "قطعة", "javascript:alert(1)"));
        Assert.DoesNotContain("javascript:", bad.Html);
        Assert.Contains("https://mohamedalistore.com", bad.Html);

        var good = EmailLayout.Invitation(new StaffInvitationMessage(
            "to@example.com", "سارة", ["Owner"], new Uri("https://mohamedalistore.com/admin")));
        Assert.Contains("https://mohamedalistore.com/admin", good.Html);
    }

    private static readonly string[] OrderStages =
    [
        OrderEmailMessage.Received, OrderEmailMessage.Confirmed, OrderEmailMessage.ReadyForPickup,
        OrderEmailMessage.Shipped, OrderEmailMessage.Invoiced, OrderEmailMessage.Cancelled, OrderEmailMessage.Unreachable
    ];

    private static readonly OrderEmailSummary Summary = new(
        [new OrderEmailLine("كرت شاشة <RTX>", 2, 2500m), new OrderEmailLine("كيبورد", 1, 349.5m)], 2849.5m, 100m, 60m, 2809.5m, 1000m);

    [Fact]
    public void Order_emails_list_the_lines_and_totals_with_the_tracking_link_and_encode_names()
    {
        foreach (var stage in OrderStages)
        {
            var content = EmailLayout.Order(new OrderEmailMessage("to@example.com", "سارة", "MA-1001", stage,
                "https://mohamedalistore.com/t/token", null, null, "INV-1", "https://mohamedalistore.com/i/token", Summary));

            Assert.Contains("كرت شاشة &lt;RTX&gt; × 2", content.Html);
            Assert.DoesNotContain("<RTX>", content.Html);
            Assert.Contains("2,500 ج.م", content.Html);
            Assert.Contains("349.50 ج.م", content.Text);
            Assert.Contains("خصم القسيمة: -100 ج.م", content.Text);
            Assert.Contains("رسوم التوصيل: 60 ج.م", content.Text);
            Assert.Contains("الإجمالي: 2,809.50 ج.م", content.Text);
            Assert.Contains("المتبقي للدفع: 1,000 ج.م", content.Text);
            Assert.Contains("https://mohamedalistore.com/t/token", content.Text);
        }
    }

    [Fact]
    public void The_received_email_shows_the_transfer_instructions_as_escaped_lines_and_only_when_there_are_some()
    {
        var with = EmailLayout.Order(new OrderEmailMessage("to@example.com", "سارة", "MA-1001", OrderEmailMessage.Received,
            "https://mohamedalistore.com/t/token", null, null, Summary: Summary, PaymentInstructions: "حوّل إلى 010 <script>\nالاسم: محمد علي"));
        Assert.Contains("طريقة الدفع", with.Html);
        Assert.Contains("حوّل إلى 010 &lt;script&gt;<br>الاسم: محمد علي", with.Html);
        Assert.DoesNotContain("<script>", with.Html);
        Assert.Contains("طريقة الدفع:\nحوّل إلى 010 <script>\nالاسم: محمد علي", with.Text);

        var without = EmailLayout.Order(new OrderEmailMessage("to@example.com", "سارة", "MA-1001", OrderEmailMessage.Received,
            "https://mohamedalistore.com/t/token", null, null, Summary: Summary));
        Assert.DoesNotContain("طريقة الدفع", without.Html);
        Assert.DoesNotContain("طريقة الدفع", without.Text);
    }

    [Fact]
    public void Transfer_instructions_go_only_with_an_order_that_is_paid_by_transfer()
    {
        var payment = new PaymentSettings { TransferInstructions = "حوّل إلى 010" };
        Assert.Equal("حوّل إلى 010", OrderEmails.PaymentInstructionsFor(OrderPaymentMethod.InstaPay, payment));
        Assert.Equal("حوّل إلى 010", OrderEmails.PaymentInstructionsFor(OrderPaymentMethod.Wallet, payment));
        Assert.Equal("حوّل إلى 010", OrderEmails.PaymentInstructionsFor(OrderPaymentMethod.BankTransfer, payment));
        Assert.Null(OrderEmails.PaymentInstructionsFor(OrderPaymentMethod.CashOnDelivery, payment));
        Assert.Null(OrderEmails.PaymentInstructionsFor(OrderPaymentMethod.InstaPay, new PaymentSettings()));
    }

    [Fact]
    public void The_invoice_email_links_the_invoice_and_the_tracking_page_and_the_unreachable_one_asks_for_a_reply()
    {
        var invoiced = EmailLayout.Order(new OrderEmailMessage("to@example.com", "سارة", "MA-1001", OrderEmailMessage.Invoiced,
            "https://mohamedalistore.com/t/token", null, null, "INV-1", "https://mohamedalistore.com/i/token", Summary));
        Assert.Contains("https://mohamedalistore.com/i/token", invoiced.Text);
        Assert.Contains("https://mohamedalistore.com/t/token", invoiced.Text);

        var unreachable = EmailLayout.Order(new OrderEmailMessage("to@example.com", "سارة", "MA-1001", OrderEmailMessage.Unreachable,
            "https://mohamedalistore.com/t/token", null, null));
        Assert.Contains("تعذّر التواصل", unreachable.Subject);
        Assert.Contains("نتمكن من الوصول إليك", unreachable.Text);
        Assert.DoesNotContain("تفاصيل الطلب", unreachable.Text);
    }

    [Theory]
    [InlineData("en", "Warranty Information", "Use the item code or serial number to check the warranty status.")]
    [InlineData("ar", "معلومات الضمان", "للتحقق من حالة الضمان، استخدم كود القطعة أو رقمها التسلسلي.")]
    public void The_invoice_email_shows_warranty_lookup_instructions_separately_from_the_invoice_number(
        string language, string heading, string instructions)
    {
        const string invoice = "INV-2026-0042";
        const string warrantyUrl = "https://mohamedalistore.com/warranty";
        var message = new OrderEmailMessage("to@example.com", "Sara", "MA-2001", OrderEmailMessage.Invoiced,
            "https://mohamedalistore.com/t/abc", null, null, invoice, "https://mohamedalistore.com/i/xyz",
            WarrantyEnabled: true, WarrantyLookupUrl: warrantyUrl, Language: language);

        var enabled = EmailLayout.Order(message);
        Assert.Contains(invoice, enabled.Subject);
        foreach (var body in new[] { enabled.Html, enabled.Text })
        {
            Assert.Contains(heading, body);
            var headingStart = body.IndexOf(heading, StringComparison.Ordinal);
            Assert.Contains(invoice, body[..headingStart]);
            Assert.Contains(instructions, body[headingStart..]);
            Assert.Contains(warrantyUrl, body[headingStart..]);
            Assert.DoesNotContain(invoice, body[headingStart..]);
        }

        var disabled = EmailLayout.Order(message with { WarrantyEnabled = false });
        foreach (var body in new[] { disabled.Html, disabled.Text })
        {
            Assert.Contains(invoice, body);
            Assert.DoesNotContain(heading, body);
            Assert.DoesNotContain(instructions, body);
            Assert.DoesNotContain(warrantyUrl, body);
        }
    }

    [Fact]
    public void Every_message_has_a_plain_text_body_and_an_html_view()
    {
        foreach (var content in Everything())
        {
            using var message = SmtpEmailProvider.BuildMessage(Options, "to@example.com", "سارة", content);
            Assert.False(message.IsBodyHtml, content.Subject);
            Assert.False(string.IsNullOrWhiteSpace(message.Body), content.Subject);
            var view = Assert.Single(message.AlternateViews);
            Assert.Equal("text/html", view.ContentType.MediaType);
            Assert.Equal("utf-8", view.ContentType.CharSet?.ToLowerInvariant());
        }
    }

    private static IEnumerable<EmailContent> Everything()
    {
        yield return EmailLayout.Code(
            new EmailCodeMessage("to@example.com", "سارة", "123456", Now.AddMinutes(10), EmailCodePurpose.SignIn), Now);
        yield return EmailLayout.Invitation(new StaffInvitationMessage(
            "to@example.com", "سارة", ["Owner"], new Uri("https://mohamedalistore.com/admin")));
        yield return EmailLayout.EmailChange(new EmailChangeMessage(
            "new@example.com", "سارة", new Uri("https://mohamedalistore.com/account/email")));
        yield return EmailLayout.NewDevice(new NewDeviceSignInMessage(
            "to@example.com", "سارة", "لابتوب", "Chrome", Now));

        foreach (var stage in OrderStages)
        {
            yield return EmailLayout.Order(new OrderEmailMessage(
                "to@example.com", "سارة", "MA-1001", stage, "https://mohamedalistore.com/t/token",
                "أرامكس", "WB-1", "INV-1", "https://mohamedalistore.com/i/token", Summary));
        }

        yield return EmailLayout.BackInStock(new BackInStockEmailMessage(
            "to@example.com", "سارة", "كرت شاشة", "https://mohamedalistore.com/p/card"));
        yield return EmailLayout.ReturnUpdate(new ReturnEmailMessage(
            "to@example.com", "سارة", "MA-1001", "RTX 4070", ReturnEmailMessage.Approved, 15000m, "سليمة", "https://mohamedalistore.com/t/token"));
        yield return EmailLayout.AdminOrderAlert(new AdminOrderAlertMessage(
            "admin@mohamedalistore.com", "MA-1001", "سارة", "01012345678", 2, 2809.5m, "Delivery", "CashOnDelivery",
            "https://mohamedalistore.com/admin/orders/1"));
    }

    [Fact]
    public void Email_suite_v2_supports_english_dark_mode_cairo_time_branding_pickup_warranty_and_returns()
    {
        var branding = new EmailBranding(
            SiteUrl: "https://mohamedalistore.rigxhardware.com",
            WhatsAppNumber: "201289186840",
            PhoneNumber: "201289186840",
            PickupAddress: "Smouha, Alexandria",
            PickupHours: "12 PM - 10 PM",
            ManageDevicesUrl: "https://mohamedalistore.rigxhardware.com/account/profile");

        var codeEn = EmailLayout.Code(
            new EmailCodeMessage("to@example.com", "Sara", "654321", Now.AddMinutes(5), EmailCodePurpose.SignIn, "en"), Now, branding);
        Assert.Contains("dir=\"ltr\" lang=\"en\"", codeEn.Html);
        Assert.Contains("Hello Sara,", codeEn.Html);
        Assert.Contains("prefers-color-scheme: dark", codeEn.Html);
        Assert.Contains("https://wa.me/201289186840", codeEn.Html);
        Assert.Contains("https://mohamedalistore.rigxhardware.com", codeEn.Html);

        var newDevice = EmailLayout.NewDevice(
            new NewDeviceSignInMessage("to@example.com", "Sara", "Windows PC", "Chrome", Now, "en"), branding);
        Assert.Contains("Cairo time", newDevice.Html);
        Assert.Contains("https://mohamedalistore.rigxhardware.com/account/profile", newDevice.Html);

        var pickup = EmailLayout.Order(new OrderEmailMessage(
            "to@example.com", "Sara", "MA-2001", OrderEmailMessage.ReadyForPickup, "https://mohamedalistore.rigxhardware.com/t/abc",
            null, null, Summary: Summary, IsPickup: true, Language: "en"), branding);
        Assert.Contains("ready for pickup", pickup.Subject, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("google.com/maps/search", pickup.Html);
        Assert.Contains("Smouha, Alexandria", pickup.Html);

        var invoiced = EmailLayout.Order(new OrderEmailMessage(
            "to@example.com", "Sara", "MA-2001", OrderEmailMessage.Invoiced, "https://mohamedalistore.rigxhardware.com/t/abc",
            null, null, "INV-99", "https://mohamedalistore.rigxhardware.com/i/xyz", Summary,
            WarrantyEnabled: true, WarrantyLookupUrl: "https://mohamedalistore.rigxhardware.com/warranty", Language: "en"), branding);
        Assert.Contains("INV-99", invoiced.Html);
        Assert.Contains("https://mohamedalistore.rigxhardware.com/warranty\"", invoiced.Html);

        var cancelled = EmailLayout.Order(new OrderEmailMessage(
            "to@example.com", "Sara", "MA-2001", OrderEmailMessage.Cancelled, "https://mohamedalistore.rigxhardware.com/t/abc",
            null, null, CancellationReason: "Out of stock", Language: "en"), branding);
        Assert.Contains("cancelled", cancelled.Subject, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Out of stock", cancelled.Html);

        var retApproved = EmailLayout.ReturnUpdate(new ReturnEmailMessage(
            "to@example.com", "Sara", "MA-2001", "RTX 4070", ReturnEmailMessage.Approved, 12000m, "Tested OK",
            "https://mohamedalistore.rigxhardware.com/t/abc", "en"), branding);
        Assert.Contains("12,000 EGP", retApproved.Html);
        Assert.Contains("Tested OK", retApproved.Html);
    }
}
