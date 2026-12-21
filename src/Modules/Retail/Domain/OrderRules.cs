using System.Security.Cryptography;
using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

/// <summary>"هتستخدمه في إيه؟" on an order: the build usages plus "upgrade my PC" and a free-text "other".</summary>
public static class OrderUsage
{
    public const string Upgrade = "Upgrade";
    public const string Other = "Other";

    private static readonly string[] All =
        [AssemblyUsage.Gaming, AssemblyUsage.Editing, AssemblyUsage.StudyWork, AssemblyUsage.Streaming, Upgrade, Other];

    /// <summary>Optional answer; "Other" needs its text, the note is dropped for every other answer.</summary>
    public static (string? Usage, string? Note) Parse(string? value, string? note)
    {
        if (string.IsNullOrWhiteSpace(value)) return (null, null);
        var usage = All.FirstOrDefault(entry => entry == value.Trim())
            ?? throw new RetailException(400, "Usage must be Gaming, Editing, StudyWork, Streaming, Upgrade or Other.");
        if (usage != Other) return (usage, null);
        var text = OrderRules.Optional(note, 200, "Usage note")
            ?? throw new RetailException(400, "Write the usage when choosing Other.");
        return (usage, text);
    }
}

/// <summary>Structured Egyptian delivery address (governorate code from <see cref="EgyptGovernorates"/>).</summary>
public sealed record OrderAddress(string? Governorate, string? Area, string? Street, string? Building, string? Landmark);

/// <summary>Order rules shared by checkout, POS, the status workflow and the public tracking page (business §5).</summary>
public static class OrderRules
{
    public const int MaxLines = 50;
    public const int MaxReservationHours = 720;

    /// <summary>
    /// Online, the in-build price is for a PC built in the builder: the in-build lines must include a processor and a
    /// motherboard (owner decision, 13 Nov 2026). Without them every part is sold at its "alone" price.
    /// </summary>
    public static void EnsureBuildPrice(IReadOnlyCollection<Guid?> inBuildCategoryIds, BuildPriceRule? rule)
    {
        var categories = inBuildCategoryIds.OfType<Guid>().ToList();
        if (rule is null || !categories.Any(rule.CpuCategoryIds.Contains) || !categories.Any(rule.BoardCategoryIds.Contains))
            throw new RetailException(400, "The in-build price needs a processor and a motherboard in the same build.",
                extensions: new Dictionary<string, object?> { ["code"] = "BUNDLE_CONDITION_LOST" });
    }

    /// <summary>
    /// P05-DEC-05: Online, every unit priced with <see cref="OrderPriceOption.WithBoard"/> requires an actual qualifying
    /// motherboard in the same order at a strict 1:1 ratio.
    /// </summary>
    public static void EnsureWithBoardPrice(int withBoardUnits, int qualifyingBoardUnits, BuildPriceRule? rule)
    {
        if (withBoardUnits <= 0) return;
        if (rule is null || rule.BoardCategoryIds.Count == 0 || qualifyingBoardUnits < withBoardUnits)
        {
            throw new RetailException(
                400,
                "The with-board price requires one qualifying motherboard in the same order for each item using it.",
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = "WITH_BOARD_CONDITION_LOST",
                    ["requiredBoards"] = withBoardUnits,
                    ["availableBoards"] = qualifyingBoardUnits
                });
        }
    }

    public static string Required(string? value, int maxLength, string label)
    {
        var text = Optional(value, maxLength, label);
        return text ?? throw new RetailException(400, $"{label} is required.");
    }

    public static string? Optional(string? value, int maxLength, string label)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var text = string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (text.Length > maxLength) throw new RetailException(400, $"{label} must be at most {maxLength} characters.");
        return text;
    }

    /// <summary>
    /// Phone numbers are kept as digits only (8–15), and an Egyptian mobile in international form (+20 / 0020) is stored
    /// in its local form (01…), so blacklist, customer search and warranty lookup match any spelling.
    /// </summary>
    public static string Phone(string? value) => TryPhone(value) ?? throw new RetailException(400, "Enter a valid phone number.");

    /// <summary>The stored form of a phone number, or null when it is not a valid number (see <see cref="Phone"/>).</summary>
    public static string? TryPhone(string? value)
    {
        var digits = new string((value ?? string.Empty).Where(char.IsAsciiDigit).ToArray());
        if (digits.Length == 15 && digits.StartsWith("002001", StringComparison.Ordinal)) digits = digits[4..];
        else if (digits.Length == 14 && digits.StartsWith("00201", StringComparison.Ordinal)) digits = digits[3..];
        else if (digits.Length == 13 && digits.StartsWith("2001", StringComparison.Ordinal)) digits = digits[2..];
        else if (digits.Length == 12 && digits.StartsWith("201", StringComparison.Ordinal)) digits = "0" + digits[2..];
        return digits.Length is < 8 or > 15 ? null : digits;
    }

    /// <summary>
    /// The separate WhatsApp number of a customer whose phone is not on WhatsApp: null when the phone is (nothing else is needed)
    /// or none was given; 400 when one was given and is not a valid number.
    /// </summary>
    public static string? WhatsAppNumber(OrderCustomer? customer) =>
        WhatsAppNumber(customer?.PhoneHasWhatsApp == true, customer?.WhatsAppNumber);

    public static string? WhatsAppNumber(bool phoneHasWhatsApp, string? whatsAppNumber)
    {
        if (phoneHasWhatsApp || string.IsNullOrWhiteSpace(whatsAppNumber)) return null;
        return TryPhone(whatsAppNumber) ?? throw new RetailException(400, "Enter a valid WhatsApp number.");
    }

    public static string? Email(string? value)
    {
        var email = Optional(value, 256, "Email")?.ToLowerInvariant();
        if (email is null) return null;
        if (email.Any(char.IsControl)
            || email.Contains(' ')
            || !System.Net.Mail.MailAddress.TryCreate(email, out var parsed)
            || !string.Equals(parsed.Address, email, StringComparison.Ordinal)
            || parsed.Host.IndexOf('.') is < 1
            || parsed.Host.StartsWith('.')
            || parsed.Host.EndsWith('.')
            || parsed.Host.Contains("..", StringComparison.Ordinal))
            throw new RetailException(400, "Enter a valid email address.");
        return email;
    }

    public static string? OptionalIdempotencyKey(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var clean = value.Trim();
        if (clean.Length > 128) throw new RetailException(400, "Idempotency key must be at most 128 characters.");
        if (clean.Any(char.IsControl)) throw new RetailException(400, "Idempotency key contains unsupported control characters.");
        return clean;
    }

    /// <summary>The normalised email, or null when none was given or it is not valid (see <see cref="Email"/>).</summary>
    public static string? TryEmail(string? value)
    {
        try { return Email(value); }
        catch (RetailException) { return null; }
    }

    public static string Fulfillment(string? value) => value?.Trim() switch
    {
        OrderFulfillment.Delivery => OrderFulfillment.Delivery,
        OrderFulfillment.Pickup => OrderFulfillment.Pickup,
        _ => throw new RetailException(400, "Fulfillment must be Delivery or Pickup.")
    };

    /// <summary>Delivery needs governorate, area and street; pickup keeps no address.</summary>
    public static OrderAddress? Address(OrderAddress? address, string fulfillment)
    {
        if (fulfillment == OrderFulfillment.Pickup) return null;
        var governorate = address?.Governorate?.Trim().ToUpperInvariant();
        if (governorate is null || !EgyptGovernorates.IsKnown(governorate))
            throw new RetailException(400, "Choose the governorate for delivery.");
        return new OrderAddress(governorate, Required(address!.Area, 120, "Area"), Required(address.Street, 200, "Street"),
            Optional(address.Building, 120, "Building, floor and flat"), Optional(address.Landmark, 200, "Landmark"));
    }

    /// <summary>Normalized address used to match the blacklist (case, spacing and punctuation ignored).</summary>
    public static string? AddressKey(string? governorate, string? area, string? street, string? building)
    {
        if (governorate is null || area is null || street is null) return null;
        var text = string.Join('|', governorate, area, street, building ?? string.Empty).ToLowerInvariant();
        return new string(text.Where(ch => char.IsLetterOrDigit(ch) || ch == '|').ToArray());
    }

    /// <summary>Online orders pay cash on delivery, by InstaPay, by wallet or by bank transfer; the store also takes cash.</summary>
    public static string PaymentMethod(string? value, string channel)
    {
        var method = value?.Trim();
        var allowed = channel == OrderChannel.Online
            ? method is OrderPaymentMethod.CashOnDelivery or OrderPaymentMethod.InstaPay or OrderPaymentMethod.Wallet or OrderPaymentMethod.BankTransfer
            : method is OrderPaymentMethod.Cash or OrderPaymentMethod.InstaPay or OrderPaymentMethod.Wallet or OrderPaymentMethod.BankTransfer;
        return allowed ? method! : throw new RetailException(400, channel == OrderChannel.Online
            ? "Payment must be CashOnDelivery, InstaPay, Wallet or BankTransfer."
            : "Payment must be Cash, InstaPay, Wallet or BankTransfer.");
    }

    /// <summary>
    /// New → Confirmed → Preparing → Shipped → Delivered; a pickup order goes Preparing → Delivered.
    /// Any open order may be cancelled; Completed has its own action.
    /// </summary>
    public static bool CanMove(StoreOrder order, string next) => order.Status switch
    {
        OrderStatus.New => next is OrderStatus.Confirmed or OrderStatus.Cancelled,
        OrderStatus.Confirmed => next is OrderStatus.Preparing or OrderStatus.Cancelled,
        OrderStatus.Preparing => next == OrderStatus.Cancelled ||
            next == (order.FulfillmentMethod == OrderFulfillment.Delivery ? OrderStatus.Shipped : OrderStatus.Delivered),
        OrderStatus.Shipped => next is OrderStatus.Delivered or OrderStatus.Cancelled,
        OrderStatus.Delivered => next == OrderStatus.Cancelled,
        _ => false
    };

    /// <summary>Stock is held for the order only while it waits to leave the store.</summary>
    public static bool HoldsReservation(string status) => status is OrderStatus.Confirmed or OrderStatus.Preparing;

    /// <summary>Open-order customer contact & delivery address details may be corrected only before shipping or delivery (P06-DEC-01).</summary>
    public static bool CanEditCustomerContact(StoreOrder order) =>
        order.Status is OrderStatus.New or OrderStatus.Confirmed or OrderStatus.Preparing;

    public static void EnsureCanEditCustomerContact(StoreOrder order)
    {
        if (!CanEditCustomerContact(order))
            throw new RetailException(409, "Customer contact and address can only be edited before shipping or delivery.",
                extensions: new Dictionary<string, object?> { ["code"] = "ORDER_CONTACT_EDIT_LOCKED" });
    }

    public static void ValidateReservationHours(int hours)
    {
        if (hours is < 1 or > MaxReservationHours)
            throw new RetailException(400, $"Reservation must be between 1 and {MaxReservationHours} hours.");
    }

    /// <summary>A blacklisted customer's order is confirmed only after full prepayment.</summary>
    public static void EnsureCanConfirm(StoreOrder order)
    {
        if (order.IsBlacklisted && order.PaymentStatus != PaymentStatus.Paid)
            throw new RetailException(409, "This customer is on the blacklist: confirm the order only after full prepayment.");
    }

    /// <summary>Remaining net collected balance on the order (never negative).</summary>
    public static decimal NetPaid(StoreOrder order) => Math.Max(0m, decimal.Round(order.PaidAmount - order.RefundedAmount, 2));

    /// <summary>An order with net paid money cannot be cancelled until the paid balance is refunded.</summary>
    public static void EnsureCanCancel(StoreOrder order)
    {
        var netPaid = NetPaid(order);
        if (netPaid > 0m)
            throw new RetailException(409, $"This order has {netPaid:0.##} paid that must be refunded before cancelling.");
    }

    /// <summary>Pre-delivery full net-collected refund is allowed only before delivery and while net collected balance is positive (P06-DEC-02).</summary>
    public static void EnsureCanPreDeliveryRefund(StoreOrder order)
    {
        if (order.Status is OrderStatus.Delivered or OrderStatus.Completed)
            throw new RetailException(409, "Pre-delivery refunds are only available before delivery. Use the returns workflow after delivery.",
                extensions: new Dictionary<string, object?> { ["code"] = "POST_DELIVERY_USE_RETURNS" });
        if (order.Status == OrderStatus.Cancelled)
            throw new RetailException(409, "A cancelled order cannot be refunded.");
        if (NetPaid(order) <= 0m)
            throw new RetailException(409, "There is no remaining paid balance to refund on this order.",
                extensions: new Dictionary<string, object?> { ["code"] = "NO_REFUNDABLE_BALANCE" });
    }

    /// <summary>Once an order's payment is refunded, it cannot progress forward and may only be cancelled.</summary>
    public static void EnsureStatusMoveAllowedForPayment(StoreOrder order, string next)
    {
        if (order.PaymentStatus == PaymentStatus.Refunded && next != OrderStatus.Cancelled)
            throw new RetailException(409, "A refunded order can only be cancelled.");
    }

    public static decimal Remaining(StoreOrder order) =>
        order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Waived or PaymentStatus.Refunded ? 0m : Math.Max(0m, order.Total - order.PaidAmount);

    /// <summary>What the customer still owes before the order is prepared (shipping and deposit); zero once paid, waived, or refunded.</summary>
    public static decimal UpfrontDue(StoreOrder order) =>
        order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Waived or PaymentStatus.Refunded ? 0m : Math.Max(0m, order.UpfrontAmount - order.PaidAmount);

    /// <summary>A deposit can be waived while the order is open, has one, and none of it has been paid yet.</summary>
    public static bool CanWaiveDeposit(StoreOrder order) =>
        order.DepositAmount > 0m && order.Status is not (OrderStatus.Completed or OrderStatus.Cancelled)
        && order.PaymentStatus is not (PaymentStatus.Paid or PaymentStatus.Waived or PaymentStatus.Refunded)
        && order.PaidAmount <= order.UpfrontAmount - order.DepositAmount;

    public static void EnsureDepositWaivable(StoreOrder order)
    {
        if (!CanWaiveDeposit(order))
            throw new RetailException(409, "This order has no deposit that can still be waived.");
    }

    /// <summary>
    /// Full payment waiver drops the order's collectible price and is allowed only on an open order with zero collected payment
    /// (P06-DEC-03). Once any payment is collected (e.g. 500 on a 2000 order), waiver is refused and the remaining balance stays due.
    /// </summary>
    public static void EnsurePaymentWaivable(StoreOrder order)
    {
        if (order.Status is OrderStatus.Completed or OrderStatus.Cancelled)
            throw new RetailException(409, "A closed order cannot change payment.");
        if (order.PaymentStatus == PaymentStatus.Paid)
            throw new RetailException(409, "A paid order cannot be waived.");
        if (order.PaymentStatus == PaymentStatus.Waived)
            throw new RetailException(409, "Payment was waived for this order.");
        if (order.PaymentStatus == PaymentStatus.Refunded)
            throw new RetailException(409, "A refunded order cannot be waived.");
        if (order.PaidAmount > 0m || order.Payments.Count > 0)
            throw new RetailException(409, "Payment cannot be waived after any payment has been collected.",
                extensions: new Dictionary<string, object?> { ["code"] = "PAYMENT_ALREADY_COLLECTED" });
    }

    public static void EnsureUpfrontPaid(StoreOrder order)
    {
        if (UpfrontDue(order) > 0m)
            throw new RetailException(409, "Collect the upfront payment (shipping and deposit) before preparing the order.");
    }

    public static void ValidatePayment(decimal amount)
    {
        if (amount <= 0 || decimal.Round(amount, 2) != amount)
            throw new RetailException(400, "A payment must be a positive amount with at most 2 decimals.");
    }

    public static void ValidateRating(int score)
    {
        if (score is < 1 or > 5) throw new RetailException(400, "Rating must be from 1 to 5.");
    }

    /// <summary>
    /// POS discount limit: <paramref name="unlimited"/> (owner/manager permission) skips it; otherwise the total discount
    /// may not exceed <paramref name="maxPercent"/> of the shown prices.
    /// </summary>
    public static void EnsureDiscountAllowed(decimal shownTotal, decimal discount, decimal maxPercent, bool unlimited)
    {
        if (unlimited || discount <= 0) return;
        if (discount > decimal.Round(shownTotal * maxPercent / 100m, 2))
            throw new RetailException(403, $"The discount is above your limit ({maxPercent:0.##}% of the shown price).");
    }

    /// <summary>Unguessable token for the public tracking link (/t/{token}).</summary>
    public static string NewTrackingToken() => NewToken(16);

    /// <summary>Random URL-safe token (base64url, no padding) from <paramref name="byteCount"/> random bytes.</summary>
    public static string NewToken(int byteCount) =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(byteCount)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
