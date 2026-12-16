namespace HardwareStore.Modules.Storefront;

/// <summary>
/// Payment methods and the upfront rule: shipping is paid upfront, plus a deposit (default 10%) when the
/// order is above the threshold (default 10,000 EGP). Pickup from the store needs nothing upfront.
/// </summary>
public sealed record PaymentSettings : IStoreSettingsSection<PaymentSettings>
{
    public static string Key => "payment";
    public static PaymentSettings Read(StoreSettings settings) => settings.Payment;
    public static void Write(StoreSettings settings, PaymentSettings value) => settings.Payment = value;

    /// <summary>False = no deposit is asked at all (shipping may still be); the owner can also waive it order by order.</summary>
    public bool DepositRequired { get; init; } = true;
    public decimal DepositThreshold { get; init; } = 10_000m;
    public decimal DepositPercent { get; init; } = 10m;
    public bool ShippingPaidUpfront { get; init; } = true;
    public bool CashOnDeliveryEnabled { get; init; } = true;
    public bool InstaPayEnabled { get; init; }
    public string? InstaPayAddress { get; init; }
    public string? InstaPayInstructions { get; init; }
    public bool WalletEnabled { get; init; }
    public string? WalletNumber { get; init; }
    public string? WalletInstructions { get; init; }
    public bool BankTransferEnabled { get; init; }
    public string? BankTransferDetails { get; init; }
    public string? BankTransferInstructions { get; init; }
    /// <summary>WhatsApp / phone number where customers send transfer confirmation screenshots.</summary>
    public string? TransferScreenshotPhone { get; init; }
    /// <summary>Plain text the customer sees when paying by transfer, wallet or InstaPay (where to send, which name, what to write on it); empty = nothing is shown.</summary>
    public string? TransferInstructions { get; init; }

    public const int TransferInstructionsMaxLength = 600;

    public decimal DepositFor(decimal subtotal) =>
        DepositRequired && subtotal > DepositThreshold
            ? decimal.Round(subtotal * DepositPercent / 100m, 2, MidpointRounding.AwayFromZero)
            : 0m;

    public UpfrontPayment UpfrontFor(decimal subtotal, decimal shippingFee, bool pickup)
    {
        if (pickup)
            return new UpfrontPayment(0m, 0m, 0m);
        var shipping = ShippingPaidUpfront ? shippingFee : 0m;
        var deposit = DepositFor(subtotal);
        return new UpfrontPayment(shipping, deposit, shipping + deposit);
    }

    public PaymentSettings Normalize()
    {
        if (DepositPercent is < 0 or > 100 || decimal.Round(DepositPercent, 2) != DepositPercent)
            throw new StorefrontException(400, "Deposit percent must be between 0 and 100 with at most 2 decimals.");
        if (!CashOnDeliveryEnabled && !InstaPayEnabled && !WalletEnabled && !BankTransferEnabled)
            throw new StorefrontException(400, "At least one payment method must be enabled.");
        var instaPay = ContentText.Optional(InstaPayAddress, 100, "InstaPay address");
        var wallet = SettingsValues.OptionalPhoneDigits(WalletNumber, "Wallet number");
        var bankDetails = ContentText.Optional(BankTransferDetails, 300, "Bank transfer details");
        var screenshotPhone = SettingsValues.OptionalPhoneDigits(TransferScreenshotPhone, "Transfer screenshot phone");
        if (InstaPayEnabled && instaPay is null)
            throw new StorefrontException(400, "InstaPay needs an InstaPay address before it can be enabled.");
        if (WalletEnabled && wallet is null)
            throw new StorefrontException(400, "Wallet payment needs a wallet number before it can be enabled.");
        if (BankTransferEnabled && bankDetails is null)
            throw new StorefrontException(400, "Bank transfer needs account details before it can be enabled.");
        return this with
        {
            DepositThreshold = SettingsValues.Money(DepositThreshold, "Deposit threshold"),
            InstaPayAddress = instaPay,
            InstaPayInstructions = ContentText.Optional(InstaPayInstructions, TransferInstructionsMaxLength, "InstaPay instructions"),
            WalletNumber = wallet,
            WalletInstructions = ContentText.Optional(WalletInstructions, TransferInstructionsMaxLength, "Wallet instructions"),
            BankTransferDetails = bankDetails,
            BankTransferInstructions = ContentText.Optional(BankTransferInstructions, TransferInstructionsMaxLength, "Bank transfer instructions"),
            TransferScreenshotPhone = screenshotPhone,
            TransferInstructions = ContentText.Optional(TransferInstructions, TransferInstructionsMaxLength, "Transfer instructions")
        };
    }
}

public sealed record UpfrontPayment(decimal Shipping, decimal Deposit, decimal Total);
