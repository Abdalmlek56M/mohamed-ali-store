using System.Collections.Concurrent;

namespace HardwareStore.Modules.Identity;

/// <summary>Store identity and contact details rendered in email footers, pickup boxes and device alerts.</summary>
public sealed record EmailBranding(
    string SiteUrl = "https://mohamedalistore.com",
    string? WhatsAppNumber = null,
    string? PhoneNumber = null,
    string? PickupAddress = null,
    string? PickupHours = null,
    string? ManageDevicesUrl = null)
{
    public static readonly EmailBranding Default = new();
}

/// <summary>Resolves live store branding for outgoing emails (implemented by the Host using StoreSettings + links).</summary>
public interface IEmailBrandingProvider
{
    Task<EmailBranding> GetAsync(CancellationToken cancellationToken = default);
}

/// <summary>Fallback branding provider used in tests or when no store settings provider is registered.</summary>
public sealed class DefaultEmailBrandingProvider(IdentityLinks? links = null) : IEmailBrandingProvider
{
    public Task<EmailBranding> GetAsync(CancellationToken cancellationToken = default)
    {
        if (links?.SignIn is { } signIn && (signIn.Scheme == Uri.UriSchemeHttps || signIn.Host is "localhost" or "127.0.0.1"))
        {
            var origin = signIn.GetLeftPart(UriPartial.Authority);
            return Task.FromResult(new EmailBranding(
                SiteUrl: origin,
                ManageDevicesUrl: $"{origin}/account/profile"));
        }
        return Task.FromResult(EmailBranding.Default);
    }
}

/// <summary>A sign-in or step-up code (see <see cref="Authentication.EmailCodePurpose"/>).</summary>
public sealed record EmailCodeMessage(
    string Email,
    string FullName,
    string Code,
    DateTimeOffset ExpiresAtUtc,
    string Purpose,
    string? Language = null);

/// <summary>Tells an invited staff member to sign in with this email (code or Google). No password, no link token.</summary>
public sealed record StaffInvitationMessage(
    string Email,
    string FullName,
    IReadOnlyList<string> Roles,
    Uri SignInUrl,
    string? Language = null);

/// <summary>Link sent to the new address to confirm an email change.</summary>
public sealed record EmailChangeMessage(
    string NewEmail,
    string FullName,
    Uri ConfirmUrl,
    string? Language = null);

/// <summary>Tells the account owner about a sign-in from a device it has not used before.</summary>
public sealed record NewDeviceSignInMessage(
    string Email,
    string FullName,
    string Device,
    string Browser,
    DateTimeOffset SignedInAtUtc,
    string? Language = null);

/// <summary>Delivers Identity and transactional store emails. Called only by the outbox processor, never inside a request.</summary>
public interface IEmailProvider
{
    Task SendEmailCodeAsync(EmailCodeMessage message, CancellationToken cancellationToken = default);
    Task SendStaffInvitationAsync(StaffInvitationMessage message, CancellationToken cancellationToken = default);
    Task SendEmailChangeVerificationAsync(EmailChangeMessage message, CancellationToken cancellationToken = default);
    Task SendNewDeviceSignInAsync(NewDeviceSignInMessage message, CancellationToken cancellationToken = default);
    Task SendOrderUpdateAsync(OrderEmailMessage message, CancellationToken cancellationToken = default);
    Task SendBackInStockAsync(BackInStockEmailMessage message, CancellationToken cancellationToken = default);
    Task SendReturnUpdateAsync(ReturnEmailMessage message, CancellationToken cancellationToken = default);
    Task SendAdminOrderAlertAsync(AdminOrderAlertMessage message, CancellationToken cancellationToken = default);
}

/// <summary>Tells a notify-me customer that the item they asked about is available again; the link opens its page.</summary>
public sealed record BackInStockEmailMessage(
    string Email,
    string FullName,
    string ItemName,
    string ItemUrl,
    string? Language = null);

/// <summary>One ordered line shown in an order email.</summary>
public sealed record OrderEmailLine(string Name, int Quantity, decimal LineTotal);

/// <summary>What the customer ordered and what it costs, shown under the order email's message (EGP; discount and delivery fee only when not zero).</summary>
public sealed record OrderEmailSummary(IReadOnlyList<OrderEmailLine> Lines, decimal Subtotal, decimal CouponDiscount, decimal DeliveryFee,
    decimal Total, decimal Remaining);

/// <summary>
/// Order emails (business §5): <see cref="Stage"/> is Received, Confirmed, ReadyForPickup, Shipped, Invoiced, Cancelled or Unreachable;
/// every one carries the tracking link (plus the invoice & warranty links for Invoiced) and, when known, the ordered lines and totals.
/// <see cref="PaymentInstructions"/> (plain text, Received only) says how to pay an order that is paid by transfer.
/// </summary>
public sealed record OrderEmailMessage(
    string Email,
    string FullName,
    string Reference,
    string Stage,
    string TrackingUrl,
    string? CourierName,
    string? WaybillNumber,
    string? InvoiceNumber = null,
    string? InvoiceUrl = null,
    OrderEmailSummary? Summary = null,
    string? PaymentInstructions = null,
    bool WarrantyEnabled = true,
    bool IsPickup = false,
    string? CancellationReason = null,
    string? WarrantyLookupUrl = null,
    string? Language = null)
{
    public const string Received = "Received";
    public const string Confirmed = "Confirmed";
    public const string ReadyForPickup = "ReadyForPickup";
    public const string Shipped = "Shipped";
    public const string Invoiced = "Invoiced";
    public const string Cancelled = "Cancelled";
    public const string Unreachable = "Unreachable";
}

/// <summary>Notifies a customer when a return request has been approved/refunded or rejected.</summary>
public sealed record ReturnEmailMessage(
    string Email,
    string FullName,
    string Reference,
    string ItemName,
    string Stage,
    decimal RefundAmount,
    string? Notes = null,
    string? TrackingUrl = null,
    string? Language = null)
{
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
}

/// <summary>Internal notification sent to the store's configured notification email when a new online order is placed.</summary>
public sealed record AdminOrderAlertMessage(
    string Email,
    string Reference,
    string CustomerName,
    string CustomerPhone,
    int ItemCount,
    decimal Total,
    string FulfillmentMethod,
    string PaymentMethod,
    string AdminOrderUrl,
    string? Language = null);

/// <summary>Development/Testing provider. Messages stay in process memory and are never logged or sent.</summary>
public sealed class InMemoryTestEmailProvider : IEmailProvider
{
    private readonly ConcurrentQueue<EmailCodeMessage> _emailCodes = new();
    private readonly ConcurrentQueue<StaffInvitationMessage> _staffInvitations = new();
    private readonly ConcurrentQueue<EmailChangeMessage> _emailChanges = new();
    private readonly ConcurrentQueue<NewDeviceSignInMessage> _newDeviceSignIns = new();
    private readonly ConcurrentQueue<OrderEmailMessage> _orderUpdates = new();
    private readonly ConcurrentQueue<BackInStockEmailMessage> _backInStock = new();
    private readonly ConcurrentQueue<ReturnEmailMessage> _returnUpdates = new();
    private readonly ConcurrentQueue<AdminOrderAlertMessage> _adminOrderAlerts = new();

    public IReadOnlyCollection<EmailCodeMessage> EmailCodes => _emailCodes.ToArray();
    public IReadOnlyCollection<StaffInvitationMessage> StaffInvitations => _staffInvitations.ToArray();
    public IReadOnlyCollection<EmailChangeMessage> EmailChanges => _emailChanges.ToArray();
    public IReadOnlyCollection<NewDeviceSignInMessage> NewDeviceSignIns => _newDeviceSignIns.ToArray();
    public IReadOnlyCollection<OrderEmailMessage> OrderUpdates => _orderUpdates.ToArray();
    public IReadOnlyCollection<BackInStockEmailMessage> BackInStock => _backInStock.ToArray();
    public IReadOnlyCollection<ReturnEmailMessage> ReturnUpdates => _returnUpdates.ToArray();
    public IReadOnlyCollection<AdminOrderAlertMessage> AdminOrderAlerts => _adminOrderAlerts.ToArray();

    public Task SendEmailCodeAsync(EmailCodeMessage message, CancellationToken cancellationToken = default) =>
        Capture(_emailCodes, message, cancellationToken);

    public Task SendStaffInvitationAsync(StaffInvitationMessage message, CancellationToken cancellationToken = default) =>
        Capture(_staffInvitations, message, cancellationToken);

    public Task SendEmailChangeVerificationAsync(EmailChangeMessage message, CancellationToken cancellationToken = default) =>
        Capture(_emailChanges, message, cancellationToken);

    public Task SendNewDeviceSignInAsync(NewDeviceSignInMessage message, CancellationToken cancellationToken = default) =>
        Capture(_newDeviceSignIns, message, cancellationToken);

    public Task SendOrderUpdateAsync(OrderEmailMessage message, CancellationToken cancellationToken = default) =>
        Capture(_orderUpdates, message, cancellationToken);

    public Task SendBackInStockAsync(BackInStockEmailMessage message, CancellationToken cancellationToken = default) =>
        Capture(_backInStock, message, cancellationToken);

    public Task SendReturnUpdateAsync(ReturnEmailMessage message, CancellationToken cancellationToken = default) =>
        Capture(_returnUpdates, message, cancellationToken);

    public Task SendAdminOrderAlertAsync(AdminOrderAlertMessage message, CancellationToken cancellationToken = default) =>
        Capture(_adminOrderAlerts, message, cancellationToken);

    private static Task Capture<T>(ConcurrentQueue<T> queue, T message, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        queue.Enqueue(message);
        return Task.CompletedTask;
    }
}
