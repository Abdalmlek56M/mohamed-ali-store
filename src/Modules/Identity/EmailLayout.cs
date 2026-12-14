using System.Globalization;
using System.Net;
using System.Text;
using HardwareStore.Modules.Identity.Authentication;

namespace HardwareStore.Modules.Identity;

/// <summary>The subject and the two bodies of one email (plain text first, HTML second).</summary>
public sealed record EmailContent(string Subject, string Text, string Html);

/// <summary>
/// Branded HTML + plain-text email system for Mohamed Ali Computer Store (Arabic &amp; English, Dark-Mode aware).
/// Every dynamic value is HTML-encoded and every URL is validated as safe HTTPS (or localhost in dev).
/// </summary>
public static class EmailLayout
{
    private const string StoreName = "Mohamed Ali Computer Store";
    private const string DefaultSiteUrl = "https://mohamedalistore.com";
    private const string CodeBox = "display:block;direction:ltr;text-align:center;font-family:'Courier New',Consolas,monospace;font-size:32px;letter-spacing:8px;font-weight:bold;color:#075BB3;background:#EAF4FF;border:1px solid #BFDBFE;border-radius:10px;padding:18px 12px;margin:0 0 16px;";
    private const string PrimaryButton = "display:inline-block;background:#0A74E0;color:#FFFFFF;padding:13px 26px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:14px;";
    private const string SecondaryButton = "display:inline-block;background:#EEF2F7;color:#0F172A;border:1px solid #CBD5E1;padding:11px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;";
    private const string WhatsAppButton = "display:inline-block;background:#16A34A;color:#FFFFFF;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;";

    private static readonly Lazy<TimeZoneInfo> DefaultCairoZone = new(() =>
    {
        foreach (var id in new[] { "Africa/Cairo", "Egypt Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }
        }
        return TimeZoneInfo.Utc;
    });

    /// <summary>The language of an email decides its direction, greeting and copy.</summary>
    public enum EmailLanguage { Arabic, English }

    public static EmailLanguage ParseLanguage(string? language) =>
        !string.IsNullOrWhiteSpace(language) && language.Trim().StartsWith("en", StringComparison.OrdinalIgnoreCase)
            ? EmailLanguage.English
            : EmailLanguage.Arabic;

    public static string Direction(EmailLanguage language) => language == EmailLanguage.Arabic ? "rtl" : "ltr";

    /// <summary>"مرحباً فلان،" / "Hello Name," — or a neutral greeting when there is no real saved name.</summary>
    public static string Greeting(string? name, EmailLanguage language = EmailLanguage.Arabic)
    {
        var known = !string.IsNullOrWhiteSpace(name) && !name.Contains('@');
        var arabic = language == EmailLanguage.Arabic;
        if (!known) return arabic ? "مرحباً بك،" : "Hello,";
        return arabic ? $"مرحباً {Line(name)}،" : $"Hello {Line(name)},";
    }

    public static EmailContent Code(EmailCodeMessage message, DateTimeOffset? now = null, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var code = Line(message.Code);
        var stepUp = message.Purpose == EmailCodePurpose.StepUp;
        var minutes = Math.Max(1, (int)Math.Round(
            (message.ExpiresAtUtc - (now ?? DateTimeOffset.UtcNow)).TotalMinutes, MidpointRounding.AwayFromZero));

        var validity = ar
            ? $"صالح لمدة {MinutesAr(minutes)} ويُستخدم مرة واحدة فقط."
            : $"Valid for {MinutesEn(minutes)} and can only be used once.";
        var label = ar
            ? (stepUp ? "كود تأكيد العملية" : "كود تسجيل الدخول")
            : (stepUp ? "Action confirmation code" : "Sign-in verification code");
        var lead = ar
            ? (stepUp ? "استخدم الكود التالي لتأكيد العملية الحساسة في حسابك:" : "استخدم الكود التالي لتسجيل الدخول إلى حسابك:")
            : (stepUp ? "Use the code below to confirm this sensitive action on your account:" : "Use the code below to sign in to your account:");
        var ignore = ar
            ? "إذا لم تطلب هذا الكود، يمكنك تجاهل هذه الرسالة بأمان ولا تشاركه مع أي شخص."
            : "If you did not request this code, you can safely ignore this email and never share it with anyone.";
        var subject = ar
            ? (stepUp ? $"كود تأكيد العملية — {StoreName}: {code}" : $"كود الدخول — {StoreName}: {code}")
            : (stepUp ? $"Action confirmation code — {StoreName}: {code}" : $"Sign-in code — {StoreName}: {code}");

        var html = $"""
            {BadgeHtml(label, "#EAF4FF", "#075BB3", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            <div dir="ltr" class="mas-code" style="{CodeBox}">{E(code)}</div>
            <p {Attr(lang)} class="mas-muted" style="{Small(lang)}">{E(validity)}</p>
            <p {Attr(lang)} class="mas-muted" style="{Small(lang)}">{E(ignore)}</p>
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {label} ({StoreName}): {code}
            {validity}
            {ignore}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    public static EmailContent Invitation(StaffInvitationMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var subject = ar
            ? $"دعوة للانضمام إلى فريق {StoreName}"
            : $"Invitation to join the {StoreName} team";
        var url = Url(message.SignInUrl, branding);
        var roles = message.Roles.Count == 0
            ? (ar ? $"فريق {StoreName}" : $"{StoreName} team")
            : string.Join(ar ? "، " : ", ", message.Roles);

        var lead = ar
            ? $"تمت إضافتك إلى فريق {StoreName}. الصلاحيات الممنوحة لك: {roles}."
            : $"You have been added to the {StoreName} team. Assigned roles: {roles}.";
        var ctaLead = ar
            ? "سجّل الدخول إلى لوحة الإدارة من الزر التالي:"
            : "Sign in to the admin panel using the button below:";
        var note = ar
            ? "لا توجد كلمة مرور؛ يمكنك الدخول بكود يُرسل إلى بريدك الإلكتروني أو عبر حساب Google."
            : "There is no password; sign in using a 6-digit email code or your Google account.";
        var ctaLabel = ar ? "الدخول إلى لوحة الإدارة" : "Sign in to Admin Panel";

        var html = $"""
            {BadgeHtml(ar ? "دعوة فريق العمل" : "Team Invitation", "#EEF2FF", "#3730A3", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(ctaLead)}</p>
            {ButtonBlock(url, ctaLabel, lang)}
            <p {Attr(lang)} class="mas-muted" style="{Small(lang)}">{E(note)}</p>
            {FallbackLinksHtml([(ctaLabel, url)], lang)}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {lead}
            {ctaLead}
            {url}

            {note}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    public static EmailContent EmailChange(EmailChangeMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var subject = ar
            ? $"تأكيد تغيير البريد الإلكتروني — {StoreName}"
            : $"Confirm your new email address — {StoreName}";
        var url = Url(message.ConfirmUrl, branding);
        var lead = ar
            ? "لتأكيد أن هذا هو بريدك الإلكتروني الجديد، اضغط على الزر التالي:"
            : "Click the button below to confirm that this is your new email address:";
        var note = ar
            ? "الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة فقط. إذا لم تطلب هذا التغيير، تجاهل هذه الرسالة."
            : "This link is valid for 30 minutes and can only be used once. If you did not request this change, ignore this email.";
        var ctaLabel = ar ? "تأكيد البريد الإلكتروني" : "Confirm Email Address";

        var html = $"""
            {BadgeHtml(ar ? "تأكيد البريد" : "Email Verification", "#EAF4FF", "#075BB3", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            {ButtonBlock(url, ctaLabel, lang)}
            <p {Attr(lang)} class="mas-muted" style="{Small(lang)}">{E(note)}</p>
            {FallbackLinksHtml([(ctaLabel, url)], lang)}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {lead}
            {url}

            {note}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    public static EmailContent NewDevice(NewDeviceSignInMessage message, EmailBranding? branding = null, TimeZoneInfo? businessZone = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var subject = ar
            ? $"تسجيل دخول من جهاز جديد — {StoreName}"
            : $"New sign-in to your {StoreName} account";
        var zone = businessZone ?? DefaultCairoZone.Value;
        var local = TimeZoneInfo.ConvertTime(message.SignedInAtUtc, zone);
        var timeLabel = ar
            ? $"{local.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)} (توقيت القاهرة)"
            : $"{local.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)} (Cairo time)";

        var lead = ar
            ? $"تم تسجيل الدخول إلى حسابك في {StoreName} من جهاز لم نره من قبل:"
            : $"Your {StoreName} account was signed into from a new device:";
        var advice = ar
            ? "إذا كان هذا أنت، فلا حاجة لأي إجراء. وإذا لم تكن أنت، فافتح صفحة أجهزتك النشطة فوراً وسجّل الخروج من الأجهزة غير المعروفة."
            : "If this was you, no action is needed. If you do not recognize this sign-in, review your active devices immediately and sign out unknown sessions.";

        var manageUrl = !string.IsNullOrWhiteSpace(branding?.ManageDevicesUrl)
            ? Url(branding.ManageDevicesUrl, branding)
            : $"{SiteUrlOf(branding).TrimEnd('/')}{(ar ? "/ar" : "")}/account/profile";
        var ctaLabel = ar ? "مراجعة الأجهزة النشطة" : "Review Active Devices";

        var html = $"""
            {BadgeHtml(ar ? "تنبيه أمني" : "Security Alert", "#FEF3C7", "#92400E", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            <div {Attr(lang)} class="mas-box" style="{InfoBox(lang)}">
              <div style="margin-bottom:4px;"><strong>{(ar ? "المتصفح:" : "Browser:")}</strong> {E(message.Browser)}</div>
              <div style="margin-bottom:4px;"><strong>{(ar ? "الجهاز:" : "Device:")}</strong> {E(message.Device)}</div>
              <div><strong>{(ar ? "الوقت:" : "Time:")}</strong> <span dir="ltr">{E(timeLabel)}</span></div>
            </div>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(advice)}</p>
            {ButtonBlock(manageUrl, ctaLabel, lang, secondary: true)}
            {FallbackLinksHtml([(ctaLabel, manageUrl)], lang)}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {lead}
            {(ar ? "المتصفح" : "Browser")}: {message.Browser}
            {(ar ? "الجهاز" : "Device")}: {message.Device}
            {(ar ? "الوقت" : "Time")}: {timeLabel}

            {advice}
            {ctaLabel}: {manageUrl}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    public static EmailContent Order(OrderEmailMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var reference = Line(message.Reference);
        var invoiced = message.Stage == OrderEmailMessage.Invoiced;
        var invoice = Line(message.InvoiceNumber);
        var trackingUrl = Url(message.TrackingUrl, branding);
        var invoiceUrl = invoiced ? Url(message.InvoiceUrl, branding) : null;
        var primaryUrl = invoiced ? invoiceUrl! : trackingUrl;
        var primaryLabel = invoiced
            ? (ar ? "عرض الفاتورة" : "View Invoice")
            : (ar ? "تتبع الطلب" : "Track Order");

        var subject = message.Stage switch
        {
            OrderEmailMessage.Confirmed => ar ? $"تم تأكيد طلبك {reference}" : $"Order {reference} confirmed",
            OrderEmailMessage.ReadyForPickup => ar ? $"طلبك {reference} جاهز للاستلام من المتجر" : $"Order {reference} is ready for pickup",
            OrderEmailMessage.Shipped => ar ? $"تم شحن طلبك {reference}" : $"Order {reference} has shipped",
            OrderEmailMessage.Invoiced => ar
                ? $"تم تسليم طلبك {reference} وهذه فاتورتك{(invoice.Length > 0 ? $" {invoice}" : "")}"
                : $"Order {reference} delivered — Invoice{(invoice.Length > 0 ? $" {invoice}" : "")}",
            OrderEmailMessage.Received => ar ? $"تم استلام طلبك {reference}" : $"We received your order {reference}",
            OrderEmailMessage.Cancelled => ar ? $"تم إلغاء طلبك {reference}" : $"Order {reference} has been cancelled",
            OrderEmailMessage.Unreachable => ar ? $"تعذّر التواصل معك بخصوص طلبك {reference}" : $"We could not reach you about order {reference}",
            _ => ar ? $"تحديث على طلبك {reference}" : $"Update on your order {reference}"
        };

        var (badgeText, badgeBg, badgeFg) = OrderBadge(message.Stage, ar);
        var (lineText, lineHtml) = OrderLine(message, reference, ar);
        var stepperHtml = OrderStepperHtml(message.Stage, message.IsPickup, lang);
        var (summaryText, summaryHtml) = OrderSummary(message.Summary, lang);
        var (paymentText, paymentHtml) = PaymentInstructions(message.PaymentInstructions, lang);
        var (pickupText, pickupHtml) = PickupBox(message, branding, lang);
        var (warrantyText, warrantyHtml) = WarrantyBox(message, invoice, branding, lang);
        var (whatsAppText, whatsAppHtml) = UnreachableWhatsAppBlock(message, reference, branding, lang);

        var secondaryButtonHtml = invoiced
            ? ButtonBlock(trackingUrl, ar ? "تتبع الطلب" : "Track Order", lang, secondary: true)
            : "";
        var secondaryText = invoiced
            ? $"\n{(ar ? "تتبع الطلب" : "Track Order")}:\n{trackingUrl}\n"
            : "";

        var fallbacks = new List<(string Label, string Url)> { (primaryLabel, primaryUrl) };
        if (invoiced) fallbacks.Add((ar ? "تتبع الطلب" : "Track Order", trackingUrl));
        if (invoiced && message.WarrantyEnabled && !string.IsNullOrWhiteSpace(message.WarrantyLookupUrl))
            fallbacks.Add((ar ? "التحقق من الضمان" : "Check Warranty", Url(message.WarrantyLookupUrl, branding)));

        var html = $"""
            {BadgeHtml(badgeText, badgeBg, badgeFg, lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{lineHtml}</p>
            {stepperHtml}
            {pickupHtml}
            {warrantyHtml}
            {summaryHtml}
            {paymentHtml}
            {whatsAppHtml}
            {ButtonBlock(primaryUrl, primaryLabel, lang)}
            {secondaryButtonHtml}
            {FallbackLinksHtml(fallbacks, lang)}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {lineText}
            {pickupText}{warrantyText}{summaryText}{paymentText}{whatsAppText}
            {primaryLabel}:
            {primaryUrl}
            {secondaryText}
            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lineText, lang, branding));
    }

    public static EmailContent BackInStock(BackInStockEmailMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var subject = ar ? $"توفر القطعة التي طلبتها — {StoreName}" : $"Back in stock — {StoreName}";
        var url = Url(message.ItemUrl, branding);
        var leadText = ar
            ? $"القطعة التي طلبتها متوفرة الآن: {message.ItemName}."
            : $"The item you requested is now back in stock: {message.ItemName}.";
        var leadHtml = ar
            ? $"القطعة التي طلبتها متوفرة الآن: <strong>{E(message.ItemName)}</strong>."
            : $"The item you requested is now back in stock: <strong>{E(message.ItemName)}</strong>.";
        var ctaLabel = ar ? "عرض القطعة" : "View Product";

        var html = $"""
            {BadgeHtml(ar ? "متوفر الآن" : "Back in Stock", "#DCFCE7", "#166534", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{leadHtml}</p>
            {ButtonBlock(url, ctaLabel, lang)}
            {FallbackLinksHtml([(ctaLabel, url)], lang)}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {leadText}
            {ctaLabel}:
            {url}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, leadText, lang, branding));
    }

    public static EmailContent ReturnUpdate(ReturnEmailMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var reference = Line(message.Reference);
        var approved = message.Stage == ReturnEmailMessage.Approved;
        var subject = approved
            ? (ar ? $"تم قبول المرتجع للطلب {reference}" : $"Return approved for order {reference}")
            : (ar ? $"تحديث بخصوص طلب المرتجع {reference}" : $"Update on your return for order {reference}");

        var badgeText = approved
            ? (ar ? "تم قبول المرتجع" : "Return Approved")
            : (ar ? "لم يُقبل المرتجع" : "Return Declined");
        var badgeBg = approved ? "#DCFCE7" : "#FEE2E2";
        var badgeFg = approved ? "#166534" : "#991B1B";

        var lead = approved
            ? (message.RefundAmount > 0
                ? (ar
                    ? $"تم فحص وقبول مرتجع «{message.ItemName}» الخاص بالطلب {reference}، وتم اعتماد استرداد مبلغ {Money(message.RefundAmount, ar)}."
                    : $"Your return of \"{message.ItemName}\" from order {reference} has been inspected and approved with a refund of {Money(message.RefundAmount, ar)}.")
                : (ar
                    ? $"تم فحص وقبول مرتجع «{message.ItemName}» الخاص بالطلب {reference}."
                    : $"Your return of \"{message.ItemName}\" from order {reference} has been inspected and approved."))
            : (ar
                ? $"بعد فحص القطعة «{message.ItemName}» الخاصة بالطلب {reference}، تعذّر قبول طلب المرتجع."
                : $"After inspecting \"{message.ItemName}\" from order {reference}, we were unable to approve the return request.");

        var notesHtml = string.IsNullOrWhiteSpace(message.Notes)
            ? ""
            : $"""<div {Attr(lang)} class="mas-box" style="{InfoBox(lang)}"><strong>{(ar ? "ملاحظات الفحص" : "Inspection Notes")}</strong><br>{E(message.Notes.Trim())}</div>""";
        var notesText = string.IsNullOrWhiteSpace(message.Notes)
            ? ""
            : $"\n{(ar ? "ملاحظات الفحص" : "Inspection Notes")}: {message.Notes.Trim()}\n";

        var trackingUrl = !string.IsNullOrWhiteSpace(message.TrackingUrl) ? Url(message.TrackingUrl, branding) : null;
        var ctaLabel = ar ? "عرض تفاصيل الطلب" : "View Order Details";
        var buttonHtml = trackingUrl is not null ? ButtonBlock(trackingUrl, ctaLabel, lang, secondary: true) : "";
        var fallbackHtml = trackingUrl is not null ? FallbackLinksHtml([(ctaLabel, trackingUrl)], lang) : "";
        var trackingText = trackingUrl is not null ? $"\n{ctaLabel}:\n{trackingUrl}\n" : "";

        var html = $"""
            {BadgeHtml(badgeText, badgeBg, badgeFg, lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(Greeting(message.FullName, lang))}</p>
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            {notesHtml}
            {buttonHtml}
            {fallbackHtml}
            """;
        var text = $"""
            {Greeting(message.FullName, lang)}

            {lead}
            {notesText}{trackingText}
            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    public static EmailContent AdminOrderAlert(AdminOrderAlertMessage message, EmailBranding? branding = null)
    {
        var lang = ParseLanguage(message.Language);
        var ar = lang == EmailLanguage.Arabic;
        var reference = Line(message.Reference);
        var subject = ar
            ? $"طلب أونلاين جديد {reference} — {Money(message.Total, ar)}"
            : $"New online order {reference} — {Money(message.Total, ar)}";
        var url = Url(message.AdminOrderUrl, branding);
        var ctaLabel = ar ? "فتح الطلب في لوحة الإدارة" : "Open Order in Admin";
        var lead = ar
            ? $"وصل طلب جديد عبر المتجر الإلكتروني برقم {reference}."
            : $"A new online order ({reference}) has just been placed.";

        var html = $"""
            {BadgeHtml(ar ? "طلب جديد" : "New Online Order", "#EAF4FF", "#075BB3", lang)}
            <p {Attr(lang)} style="{Paragraph(lang)}">{E(lead)}</p>
            <div {Attr(lang)} class="mas-box" style="{InfoBox(lang)}">
              <div style="margin-bottom:4px;"><strong>{(ar ? "العميل:" : "Customer:")}</strong> {E(message.CustomerName)} (<span dir="ltr">{E(message.CustomerPhone)}</span>)</div>
              <div style="margin-bottom:4px;"><strong>{(ar ? "عدد القطع:" : "Items:")}</strong> {message.ItemCount.ToString(CultureInfo.InvariantCulture)}</div>
              <div style="margin-bottom:4px;"><strong>{(ar ? "الإجمالي:" : "Total:")}</strong> <span dir="ltr">{E(Money(message.Total, ar))}</span></div>
              <div style="margin-bottom:4px;"><strong>{(ar ? "الاستلام:" : "Fulfillment:")}</strong> {E(message.FulfillmentMethod)}</div>
              <div><strong>{(ar ? "الدفع:" : "Payment:")}</strong> {E(message.PaymentMethod)}</div>
            </div>
            {ButtonBlock(url, ctaLabel, lang)}
            {FallbackLinksHtml([(ctaLabel, url)], lang)}
            """;
        var text = $"""
            {lead}

            {(ar ? "العميل" : "Customer")}: {message.CustomerName} ({message.CustomerPhone})
            {(ar ? "عدد القطع" : "Items")}: {message.ItemCount.ToString(CultureInfo.InvariantCulture)}
            {(ar ? "الإجمالي" : "Total")}: {Money(message.Total, ar)}
            {(ar ? "الاستلام" : "Fulfillment")}: {message.FulfillmentMethod}
            {(ar ? "الدفع" : "Payment")}: {message.PaymentMethod}

            {ctaLabel}:
            {url}

            {StoreName}
            """;
        return new EmailContent(subject, text, Wrap(subject, html, lead, lang, branding));
    }

    private static (string Text, string Bg, string Fg) OrderBadge(string stage, bool ar) => stage switch
    {
        OrderEmailMessage.Received => (ar ? "تم استلام الطلب" : "Order Received", "#EAF4FF", "#075BB3"),
        OrderEmailMessage.Confirmed => (ar ? "تم تأكيد الطلب" : "Order Confirmed", "#E0F2FE", "#0369A1"),
        OrderEmailMessage.ReadyForPickup => (ar ? "جاهز للاستلام من المتجر" : "Ready for Pickup", "#EEF2FF", "#3730A3"),
        OrderEmailMessage.Shipped => (ar ? "تم الشحن" : "Order Shipped", "#EEF2FF", "#3730A3"),
        OrderEmailMessage.Invoiced => (ar ? "تم التسليم" : "Order Delivered", "#DCFCE7", "#166534"),
        OrderEmailMessage.Cancelled => (ar ? "تم إلغاء الطلب" : "Order Cancelled", "#FEE2E2", "#991B1B"),
        OrderEmailMessage.Unreachable => (ar ? "بانتظار تواصلك" : "Action Needed", "#FEF3C7", "#92400E"),
        _ => (ar ? "تحديث الطلب" : "Order Update", "#EAF4FF", "#075BB3")
    };

    private static string OrderStepperHtml(string stage, bool isPickup, EmailLanguage lang)
    {
        var activeIndex = stage switch
        {
            OrderEmailMessage.Received => 0,
            OrderEmailMessage.Confirmed => 1,
            OrderEmailMessage.ReadyForPickup or OrderEmailMessage.Shipped => 2,
            OrderEmailMessage.Invoiced => 3,
            _ => -1
        };
        if (activeIndex < 0) return "";
        var ar = lang == EmailLanguage.Arabic;
        var labels = ar
            ? (isPickup ? new[] { "الاستلام", "التأكيد", "جاهز بالفرع", "التسليم" } : new[] { "الاستلام", "التأكيد", "الشحن", "التسليم" })
            : (isPickup ? new[] { "Received", "Confirmed", "Ready", "Delivered" } : new[] { "Received", "Confirmed", "Shipped", "Delivered" });

        var cells = new StringBuilder();
        for (var i = 0; i < labels.Length; i++)
        {
            var done = i <= activeIndex;
            var barColor = done ? "#0A74E0" : "#CBD5E1";
            var textColor = done ? "#0A74E0" : "#64748B";
            var weight = i == activeIndex ? "700" : "600";
            cells.Append($"""<td width="25%" style="padding:0 3px;text-align:center;vertical-align:top;"><div style="height:4px;border-radius:4px;background:{barColor};margin-bottom:6px;line-height:4px;font-size:0;">&nbsp;</div><div style="font-size:11px;font-weight:{weight};color:{textColor};">{E(labels[i])}</div></td>""");
        }
        return $"""<table {Attr(lang)} role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 18px;"><tr>{cells}</tr></table>""";
    }

    private static (string Text, string Html) PickupBox(OrderEmailMessage message, EmailBranding? branding, EmailLanguage lang)
    {
        if (message.Stage is not (OrderEmailMessage.ReadyForPickup or OrderEmailMessage.Confirmed)) return ("", "");
        if (message.Stage == OrderEmailMessage.Confirmed && !message.IsPickup) return ("", "");
        if (string.IsNullOrWhiteSpace(branding?.PickupAddress)) return ("", "");

        var ar = lang == EmailLanguage.Arabic;
        var address = branding.PickupAddress.Trim();
        var hours = string.IsNullOrWhiteSpace(branding.PickupHours) ? null : branding.PickupHours.Trim();
        var mapsUrl = $"https://www.google.com/maps/search/?api=1&query={Uri.EscapeDataString(address)}";

        var hoursHtml = hours is null ? "" : $"""<div style="margin-top:4px;"><strong>{(ar ? "مواعيد العمل:" : "Hours:")}</strong> {E(hours)}</div>""";
        var html = $"""
            <div {Attr(lang)} class="mas-box" style="{InfoBox(lang)}">
              <div style="font-weight:700;margin-bottom:4px;">{(ar ? "عنوان الاستلام من المتجر" : "Store Pickup Location")}</div>
              <div>{E(address)}</div>
              {hoursHtml}
              <div style="margin-top:8px;"><a href="{E(mapsUrl)}" style="color:#0A74E0;font-weight:600;text-decoration:none;">{(ar ? "فتح الموقع على خرائط Google ↗" : "Open location in Google Maps ↗")}</a></div>
            </div>
            """;
        var hoursText = hours is null ? "" : $"\n{(ar ? "مواعيد العمل" : "Hours")}: {hours}";
        var text = $"\n{(ar ? "عنوان الاستلام" : "Pickup Address")}: {address}{hoursText}\nGoogle Maps: {mapsUrl}\n";
        return (text, html);
    }

    private static (string Text, string Html) WarrantyBox(OrderEmailMessage message, string invoice, EmailBranding? branding, EmailLanguage lang)
    {
        if (message.Stage != OrderEmailMessage.Invoiced || !message.WarrantyEnabled) return ("", "");
        var ar = lang == EmailLanguage.Arabic;
        var warrantyUrl = !string.IsNullOrWhiteSpace(message.WarrantyLookupUrl) ? Url(message.WarrantyLookupUrl, branding) : null;
        if (warrantyUrl is null && invoice.Length == 0) return ("", "");

        var linkHtml = warrantyUrl is null
            ? ""
            : $"""<div style="margin-top:8px;"><a href="{E(warrantyUrl)}" style="color:#0A74E0;font-weight:600;text-decoration:none;">{(ar ? "التحقق من حالة الضمان ↗" : "Check Warranty Status ↗")}</a></div>""";
        var invLine = invoice.Length > 0
            ? $"""<div>{(ar ? "رقم الفاتورة للضمان:" : "Invoice number for warranty:")} <strong dir="ltr">{E(invoice)}</strong></div>"""
            : "";
        var html = $"""
            <div {Attr(lang)} class="mas-box" style="{InfoBox(lang, "#16A34A")}">
              <div style="font-weight:700;margin-bottom:4px;">{(ar ? "معلومات الضمان" : "Warranty Information")}</div>
              {invLine}
              <div style="margin-top:4px;">{(ar ? "احتفظ برقم الفاتورة للتحقق من ضمان قطعك في أي وقت." : "Keep your invoice number to verify your item warranty at any time.")}</div>
              {linkHtml}
            </div>
            """;
        var text = $"\n{(ar ? "الضمان" : "Warranty")}:{(invoice.Length > 0 ? $" {invoice}" : "")}{(warrantyUrl is not null ? $"\n{warrantyUrl}" : "")}\n";
        return (text, html);
    }

    private static (string Text, string Html) UnreachableWhatsAppBlock(OrderEmailMessage message, string reference, EmailBranding? branding, EmailLanguage lang)
    {
        if (message.Stage != OrderEmailMessage.Unreachable) return ("", "");
        var digits = CleanDigits(branding?.WhatsAppNumber);
        if (digits.Length == 0) return ("", "");

        var ar = lang == EmailLanguage.Arabic;
        var prefill = ar ? $"مرحباً، بخصوص طلبي رقم {reference}" : $"Hello, regarding my order {reference}";
        var waUrl = $"https://wa.me/{digits}?text={Uri.EscapeDataString(prefill)}";
        var label = ar ? "تواصل معنا عبر واتساب الآن" : "Reply on WhatsApp Now";
        var align = ar ? "right" : "left";
        var html = $"""<p {Attr(lang)} style="margin:0 0 14px;text-align:{align};"><a href="{E(waUrl)}" style="{WhatsAppButton}">{E(label)}</a></p>""";
        var text = $"\n{label}: {waUrl}\n";
        return (text, html);
    }

    /// <summary>The ordered lines and the totals as a clean table (HTML) and as plain lines (text); nothing when there is no summary.</summary>
    private static (string Text, string Html) OrderSummary(OrderEmailSummary? summary, EmailLanguage lang)
    {
        if (summary is null || summary.Lines.Count == 0) return ("", "");
        var ar = lang == EmailLanguage.Arabic;
        var align = ar ? "right" : "left";
        var opposite = ar ? "left" : "right";
        var dir = Direction(lang);
        var headCell = $"direction:{dir};text-align:{align};padding:10px 12px;background:#EEF2F7;border-bottom:1px solid #D8DFE8;font-size:12px;font-weight:bold;color:#475569;";
        var cell = $"direction:{dir};text-align:{align};padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:14px;line-height:1.6;color:#131C29;";

        var rows = new StringBuilder();
        rows.Append($"""<tr><th class="mas-th" style="{headCell}">{(ar ? "المنتج" : "Item")}</th><th class="mas-th" style="{headCell}text-align:{opposite};white-space:nowrap;">{(ar ? "السعر" : "Price")}</th></tr>""");
        var text = new StringBuilder(ar ? "\nتفاصيل الطلب:\n" : "\nOrder summary:\n");
        foreach (var line in summary.Lines)
        {
            var name = Line(line.Name);
            rows.Append($"""<tr><td class="mas-td" style="{cell}">{E(name)} × {line.Quantity.ToString(CultureInfo.InvariantCulture)}</td><td class="mas-td" style="{cell}text-align:{opposite};white-space:nowrap;" dir="ltr">{E(Money(line.LineTotal, ar))}</td></tr>""");
            text.Append($"- {name} × {line.Quantity.ToString(CultureInfo.InvariantCulture)}: {Money(line.LineTotal, ar)}\n");
        }
        void Total(string label, decimal amount, bool strong = false)
        {
            var style = strong ? "background:#EAF4FF;color:#075BB3;font-weight:bold;" : "";
            var cls = strong ? "mas-total" : "mas-td";
            rows.Append($"""<tr><td class="{cls}" style="{cell}{style}">{E(label)}</td><td class="{cls}" style="{cell}{style}text-align:{opposite};white-space:nowrap;" dir="ltr">{E(Money(amount, ar))}</td></tr>""");
            text.Append($"{label}: {Money(amount, ar)}\n");
        }
        Total(ar ? "المجموع" : "Subtotal", summary.Subtotal);
        if (summary.CouponDiscount > 0) Total(ar ? "خصم القسيمة" : "Coupon Discount", -summary.CouponDiscount);
        if (summary.DeliveryFee > 0) Total(ar ? "رسوم التوصيل" : "Delivery Fee", summary.DeliveryFee);
        Total(ar ? "الإجمالي" : "Total", summary.Total, strong: true);
        if (summary.Remaining > 0 && summary.Remaining != summary.Total) Total(ar ? "المتبقي للدفع" : "Remaining Balance", summary.Remaining);

        var html = $"""<table {Attr(lang)} class="mas-table" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="direction:{dir};text-align:{align};border-collapse:collapse;border:1px solid #D8DFE8;border-radius:8px;overflow:hidden;margin:0 0 18px;">{rows}</table>""";
        return (text.ToString(), html);
    }

    /// <summary>How to pay by transfer: the owner's own plain text, escaped, one paragraph per line; nothing when there is none.</summary>
    private static (string Text, string Html) PaymentInstructions(string? instructions, EmailLanguage lang)
    {
        if (string.IsNullOrWhiteSpace(instructions)) return ("", "");
        var ar = lang == EmailLanguage.Arabic;
        var title = ar ? "طريقة الدفع" : "Payment Instructions";
        var lines = instructions.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var html = $"""<div {Attr(lang)} class="mas-box" style="{InfoBox(lang)}"><strong>{title}</strong><br>{string.Join("<br>", lines.Select(E))}</div>""";
        return ($"\n{title}:\n{string.Join("\n", lines)}\n", html);
    }

    /// <summary>"1,250 ج.م" or "1,250 EGP" (no decimals when the amount is whole).</summary>
    private static string Money(decimal amount, bool ar) =>
        $"{amount.ToString(amount % 1 == 0 ? "#,##0" : "#,##0.00", CultureInfo.InvariantCulture)} {(ar ? "ج.م" : "EGP")}";

    private static (string Text, string Html) OrderLine(OrderEmailMessage message, string reference, bool ar)
    {
        if (message.Stage == OrderEmailMessage.Shipped)
        {
            var courier = message.CourierName ?? (ar ? "شركة الشحن" : "the courier");
            var waybill = message.WaybillNumber;
            if (ar)
            {
                var wbText = waybill is null ? "" : $"، رقم البوليصة {waybill}";
                var wbHtml = waybill is null ? "" : $"، رقم البوليصة <strong dir=\"ltr\">{E(waybill)}</strong>";
                return ($"تم شحن طلبك {reference} مع {courier}{wbText}.",
                    $"تم شحن طلبك <strong>{E(reference)}</strong> مع {E(courier)}{wbHtml}.");
            }
            var enWbText = waybill is null ? "" : $", waybill #{waybill}";
            var enWbHtml = waybill is null ? "" : $", waybill <strong dir=\"ltr\">#{E(waybill)}</strong>";
            return ($"Your order {reference} has shipped with {courier}{enWbText}.",
                $"Your order <strong>{E(reference)}</strong> has shipped with {E(courier)}{enWbHtml}.");
        }
        if (message.Stage == OrderEmailMessage.ReadyForPickup)
        {
            return ar
                ? ($"طلبك {reference} جاهز الآن للاستلام من المتجر.", $"طلبك <strong>{E(reference)}</strong> جاهز الآن للاستلام من المتجر.")
                : ($"Your order {reference} is now ready for store pickup.", $"Your order <strong>{E(reference)}</strong> is now ready for store pickup.");
        }
        if (message.Stage == OrderEmailMessage.Invoiced)
        {
            if (ar)
                return message.WarrantyEnabled
                    ? ($"تم تسليم طلبك {reference}. هذه فاتورتك، وتتضمن ضمان كل قطعة:", $"تم تسليم طلبك <strong>{E(reference)}</strong>. هذه فاتورتك، وتتضمن ضمان كل قطعة:")
                    : ($"تم تسليم طلبك {reference}. هذه فاتورتك:", $"تم تسليم طلبك <strong>{E(reference)}</strong>. هذه فاتورتك:");
            return message.WarrantyEnabled
                ? ($"Your order {reference} has been delivered. Here is your invoice including item warranty details:", $"Your order <strong>{E(reference)}</strong> has been delivered. Here is your invoice including item warranty details:")
                : ($"Your order {reference} has been delivered. Here is your invoice:", $"Your order <strong>{E(reference)}</strong> has been delivered. Here is your invoice:");
        }
        if (message.Stage == OrderEmailMessage.Cancelled)
        {
            var reason = string.IsNullOrWhiteSpace(message.CancellationReason) ? null : Line(message.CancellationReason);
            if (ar)
            {
                var rText = reason is null ? "" : $" السبب: {reason}.";
                var rHtml = reason is null ? "" : $" السبب: {E(reason)}.";
                return ($"تم إلغاء طلبك {reference}.{rText} إذا كان لديك أي استفسار تواصل معنا.",
                    $"تم إلغاء طلبك <strong>{E(reference)}</strong>.{rHtml} إذا كان لديك أي استفسار تواصل معنا.");
            }
            var enRText = reason is null ? "" : $" Reason: {reason}.";
            var enRHtml = reason is null ? "" : $" Reason: {E(reason)}.";
            return ($"Your order {reference} has been cancelled.{enRText} Contact us if you have any questions.",
                $"Your order <strong>{E(reference)}</strong> has been cancelled.{enRHtml} Contact us if you have any questions.");
        }
        if (message.Stage == OrderEmailMessage.Unreachable)
        {
            return ar
                ? ($"حاولنا التواصل معك بخصوص طلبك {reference} ولم نتمكن من الوصول إليك. يرجى الرد علينا عبر واتساب أو الاتصال بنا في أقرب وقت لنؤكد الطلب ونجهّزه.",
                    $"حاولنا التواصل معك بخصوص طلبك <strong>{E(reference)}</strong> ولم نتمكن من الوصول إليك. يرجى الرد علينا عبر واتساب أو الاتصال بنا في أقرب وقت لنؤكد الطلب ونجهّزه.")
                : ($"We tried reaching you regarding order {reference} without success. Please reply on WhatsApp or call us soon so we can confirm and prepare your order.",
                    $"We tried reaching you regarding order <strong>{E(reference)}</strong> without success. Please reply on WhatsApp or call us soon so we can confirm and prepare your order.");
        }
        if (message.Stage == OrderEmailMessage.Confirmed)
        {
            return ar
                ? ($"تم تأكيد طلبك {reference}، ونعمل على تجهيزه الآن.", $"تم تأكيد طلبك <strong>{E(reference)}</strong>، ونعمل على تجهيزه الآن.")
                : ($"Your order {reference} is confirmed and we are preparing it now.", $"Your order <strong>{E(reference)}</strong> is confirmed and we are preparing it now.");
        }
        return ar
            ? ($"استلمنا طلبك {reference}، وسنتواصل معك لتأكيد التفاصيل قبل تجهيزه.", $"استلمنا طلبك <strong>{E(reference)}</strong>، وسنتواصل معك لتأكيد التفاصيل قبل تجهيزه.")
            : ($"We received your order {reference} and will contact you shortly to confirm details before preparation.", $"We received your order <strong>{E(reference)}</strong> and will contact you shortly to confirm details before preparation.");
    }

    private static string BadgeHtml(string label, string bg, string fg, EmailLanguage lang)
    {
        var align = lang == EmailLanguage.Arabic ? "right" : "left";
        return $"""<div {Attr(lang)} style="margin:0 0 14px;text-align:{align};"><span style="display:inline-block;background:{bg};color:{fg};font-size:12px;font-weight:700;padding:4px 11px;border-radius:999px;">{E(label)}</span></div>""";
    }

    private static string ButtonBlock(string url, string label, EmailLanguage lang, bool secondary = false)
    {
        var align = lang == EmailLanguage.Arabic ? "right" : "left";
        var style = secondary ? SecondaryButton : PrimaryButton;
        var cls = secondary ? "mas-btn-secondary" : "mas-btn-primary";
        return $"""<p {Attr(lang)} style="margin:0 0 12px;text-align:{align};"><a href="{E(url)}" class="{cls}" style="{style}">{E(label)}</a></p>""";
    }

    private static string FallbackLinksHtml(IReadOnlyList<(string Label, string Url)> links, EmailLanguage lang)
    {
        if (links.Count == 0) return "";
        var ar = lang == EmailLanguage.Arabic;
        var lead = ar ? "إذا لم يعمل الزر، انسخ الرابط في متصفحك:" : "If the button doesn't work, copy this link into your browser:";
        var lines = string.Join("<br>", links.Select(item => $"{E(item.Label)}: <span dir=\"ltr\">{E(item.Url)}</span>"));
        return $"""<div {Attr(lang)} class="mas-fallback" style="margin:18px 0 0;padding-top:12px;border-top:1px solid #E2E8F0;font-size:11px;line-height:1.7;color:#64748B;word-break:break-all;">{lead}<br>{lines}</div>""";
    }

    private static string Wrap(string subject, string body, string? preheader, EmailLanguage language, EmailBranding? branding)
    {
        var ar = language == EmailLanguage.Arabic;
        var dir = Direction(language);
        var align = ar ? "right" : "left";
        var lang = ar ? "ar" : "en";
        var attr = $"""dir="{dir}" lang="{lang}" """;
        var direction = $"direction:{dir};text-align:{align};";
        var siteUrl = SiteUrlOf(branding);

        var contactParts = new List<string>();
        var waDigits = CleanDigits(branding?.WhatsAppNumber);
        if (waDigits.Length > 0)
            contactParts.Add($"""<a href="https://wa.me/{E(waDigits)}" style="color:#0A74E0;text-decoration:none;font-weight:600;">{(ar ? "واتساب" : "WhatsApp")}</a>""");
        var phoneDigits = CleanDigits(branding?.PhoneNumber);
        if (phoneDigits.Length > 0)
            contactParts.Add($"""<a href="tel:+{E(phoneDigits)}" dir="ltr" style="color:#0A74E0;text-decoration:none;font-weight:600;">+{E(phoneDigits)}</a>""");
        contactParts.Add($"""<a href="{E(siteUrl)}" style="color:#0A74E0;text-decoration:none;font-weight:600;">{E(siteUrl)}</a>""");

        var addressHtml = !string.IsNullOrWhiteSpace(branding?.PickupAddress)
            ? $"""<p {attr}class="mas-muted" style="{direction}margin:0 0 6px;">{E(branding.PickupAddress.Trim())}</p>"""
            : "";
        var tagline = ar
            ? $"{StoreName} — قطع كمبيوتر جديدة ومستعملة"
            : $"{StoreName} — New & Used PC Hardware";
        var automated = ar
            ? "هذه رسالة آلية، يرجى عدم الرد عليها مباشرة."
            : "This is an automated message; please do not reply directly.";

        return $$"""
        <!doctype html>
        <html dir="{{dir}}" lang="{{lang}}">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="color-scheme" content="light dark">
        <meta name="supported-color-schemes" content="light dark">
        <title>{{E(subject)}}</title>
        <style>
          @media (prefers-color-scheme: dark) {
            body, .mas-outer { background:#070E1A !important; color:#E2E8F0 !important; }
            .mas-card { background:#0F1B2D !important; border-color:#1E324F !important; }
            .mas-footer { background:#0A1422 !important; border-top-color:#1E324F !important; color:#94A3B8 !important; }
            .mas-muted, .mas-fallback { color:#94A3B8 !important; border-color:#1E324F !important; }
            .mas-box { background:#13233A !important; border-color:#233B5E !important; color:#E2E8F0 !important; }
            .mas-code { background:#112645 !important; border-color:#1D4ED8 !important; color:#7CC4FF !important; }
            .mas-table { border-color:#1E324F !important; }
            .mas-th { background:#13233A !important; border-color:#1E324F !important; color:#94A3B8 !important; }
            .mas-td { border-color:#1E324F !important; color:#E2E8F0 !important; }
            .mas-total { background:#112645 !important; border-color:#1E324F !important; color:#7CC4FF !important; }
            .mas-btn-secondary { background:#16263E !important; border-color:#2D4A73 !important; color:#E2E8F0 !important; }
            p, td, div { color:#E2E8F0; }
          }
        </style>
        </head>
        <body {{attr}}class="mas-outer" style="margin:0;padding:0;background:#F4F7FA;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#131C29;{{direction}}">
        {{Preheader(preheader)}}
        <table {{attr}}class="mas-outer" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="{{direction}}border-collapse:collapse;background:#F4F7FA;">
        <tr><td align="center" style="padding:24px 12px;">
        <table {{attr}}class="mas-card" role="presentation" width="580" cellpadding="0" cellspacing="0" style="{{direction}}border-collapse:collapse;width:100%;max-width:580px;background:#FFFFFF;border:1px solid #D8DFE8;border-radius:12px;overflow:hidden;">
        <tr><td dir="ltr" align="left" style="background:#0A1422;padding:22px 26px;text-align:left;"><div style="font-family:'Segoe UI',Tahoma,Arial,sans-serif;font-size:20px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#FFFFFF;line-height:1.1;">Mohamed Ali</div><div style="font-family:'Segoe UI',Tahoma,Arial,sans-serif;font-size:11px;font-weight:600;letter-spacing:2.5px;text-transform:uppercase;color:#86DCFF;margin-top:4px;line-height:1;">Computer Store</div></td></tr>
        <tr><td style="background:#0A74E0;height:4px;line-height:4px;font-size:0;padding:0;">&nbsp;</td></tr>
        <tr><td {{attr}}style="{{direction}}padding:26px;">{{body}}</td></tr>
        <tr><td {{attr}}class="mas-footer" style="{{direction}}background:#F8FAFC;padding:18px 26px;border-top:1px solid #E2E8F0;color:#475569;font-size:12px;line-height:1.8;">
        <p {{attr}}style="{{direction}}margin:0 0 4px;font-weight:600;">{{E(tagline)}}</p>
        {{addressHtml}}
        <p {{attr}}style="{{direction}}margin:0 0 6px;">{{string.Join(" &nbsp;·&nbsp; ", contactParts)}}</p>
        <p {{attr}}class="mas-muted" style="{{direction}}margin:0;">{{E(automated)}}</p>
        </td></tr>
        </table>
        </td></tr>
        </table>
        </body>
        </html>
        """;
    }

    private static string Attr(EmailLanguage lang) => lang == EmailLanguage.Arabic ? "dir=\"rtl\" lang=\"ar\"" : "dir=\"ltr\" lang=\"en\"";

    private static string Paragraph(EmailLanguage lang)
    {
        var dir = Direction(lang);
        var align = lang == EmailLanguage.Arabic ? "right" : "left";
        return $"direction:{dir};text-align:{align};margin:0 0 14px;font-size:15px;line-height:1.8;color:#131C29;";
    }

    private static string Small(EmailLanguage lang)
    {
        var dir = Direction(lang);
        var align = lang == EmailLanguage.Arabic ? "right" : "left";
        return $"direction:{dir};text-align:{align};margin:0 0 10px;font-size:13px;line-height:1.7;color:#475569;";
    }

    private static string InfoBox(EmailLanguage lang, string accent = "#0A74E0")
    {
        var dir = Direction(lang);
        var align = lang == EmailLanguage.Arabic ? "right" : "left";
        var borderSide = lang == EmailLanguage.Arabic ? "border-right" : "border-left";
        return $"direction:{dir};text-align:{align};margin:0 0 16px;padding:14px 16px;background:#F4F7FA;border:1px solid #D8DFE8;{borderSide}:4px solid {accent};border-radius:8px;font-size:14px;line-height:1.8;color:#131C29;";
    }

    private static string MinutesAr(int count) => count switch
    {
        1 => "دقيقة واحدة",
        2 => "دقيقتين",
        <= 10 => $"{count.ToString(CultureInfo.InvariantCulture)} دقائق",
        _ => $"{count.ToString(CultureInfo.InvariantCulture)} دقيقة"
    };

    private static string MinutesEn(int count) => count == 1
        ? "1 minute"
        : $"{count.ToString(CultureInfo.InvariantCulture)} minutes";

    private static string Preheader(string? text) => string.IsNullOrWhiteSpace(text)
        ? ""
        : $"""<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">{E(Line(text))}</div>""";

    private static string E(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

    private static string Line(string? value) => (value ?? string.Empty).Replace("\r", " ").Replace("\n", " ").Trim();

    private static string CleanDigits(string? value) =>
        string.IsNullOrWhiteSpace(value) ? string.Empty : new string(value.Where(char.IsAsciiDigit).ToArray());

    private static string SiteUrlOf(EmailBranding? branding) =>
        Uri.TryCreate(branding?.SiteUrl, UriKind.Absolute, out var uri) && IsSafe(uri)
            ? uri.ToString().TrimEnd('/')
            : DefaultSiteUrl;

    private static string Url(Uri? value, EmailBranding? branding = null) =>
        value is not null && IsSafe(value) ? value.ToString() : SiteUrlOf(branding);

    private static string Url(string? value, EmailBranding? branding = null) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && IsSafe(uri) ? uri.ToString() : SiteUrlOf(branding);

    private static bool IsSafe(Uri uri) =>
        uri.Scheme == Uri.UriSchemeHttps ||
        (uri.Scheme == Uri.UriSchemeHttp &&
            (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || uri.Host == "127.0.0.1"));
}
