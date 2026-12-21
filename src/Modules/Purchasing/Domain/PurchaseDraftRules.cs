using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Purchasing;

/// <summary>Condition of a purchased piece; the same two words the store uses for stock.</summary>
public static class PurchaseCondition
{
    public const string New = "New";
    public const string Used = "Used";
}

/// <summary>A purchase request that passed every rule: cleaned fields, built lines and the money side worked out.</summary>
public sealed record CheckedPurchase(string Kind, bool KeepAsBuild, string? BuildName, DateOnly PurchaseDate, string? Notes,
    decimal Total, SellerPayment Payment, decimal Remaining, IReadOnlyList<PurchaseLine> Lines);

public static class PurchaseDraftRules
{
    public const int MaxBuildNameLength = 200;
    public const int MaxNotesLength = 2000;
    public const int MaxTradeInNoteLength = 500;
    public const int MaxSerialLength = 64;
    public const int MaxWarrantyLabelLength = 64;
    public const int MaxInternalNoteLength = 1000;
    public const int MaxSpecs = 40;
    private const int MaxSpecKeyLength = 64;
    private const int MaxSpecValueLength = 200;

    public static CheckedPurchase Check(PurchaseRequest request, DateOnly today)
    {
        var requested = request.Lines ?? [];
        var kind = request.Kind?.Trim() ?? string.Empty;
        PurchaseRules.CheckShape(kind, requested.Count, request.KeepAsBuild);
        var seenIds = new HashSet<Guid>();
        foreach (var line in requested)
        {
            if (line.Id is Guid lineId)
            {
                if (lineId == Guid.Empty)
                    throw new PurchasingException(400, "Purchase line id is invalid.");
                if (!seenIds.Add(lineId))
                    throw new PurchasingException(400, "Duplicate purchase line id in draft request.");
            }
        }
        var lines = requested.Select(BuildLine).ToList();
        var total = decimal.Round(lines.Sum(line => line.LineTotal), 2);
        var paidAmount = decimal.Round(request.PaidAmount, 2);
        var tradeInValue = decimal.Round(request.TradeInValue, 2);
        var method = request.PaymentMethod?.Trim() ?? string.Empty;
        var moneyAccountId = request.PayFromCash && PurchaseRules.MoneyMethodOf(method) is not null ? request.MoneyAccountId : null;
        var payment = new SellerPayment(method, paidAmount, tradeInValue,
            TextRules.Optional(request.TradeInNote, MaxTradeInNoteLength, "Trade-in note"), request.PayFromCash, moneyAccountId);
        var remaining = PurchaseRules.Remaining(total, payment);
        var buildName = request.KeepAsBuild ? TextRules.Optional(request.BuildName, MaxBuildNameLength, "Build name") : null;
        return new CheckedPurchase(kind, request.KeepAsBuild, buildName, request.PurchaseDate ?? today,
            TextRules.Optional(request.Notes, MaxNotesLength, "Notes"), total, payment, remaining, lines);
    }

    private static PurchaseLine BuildLine(PurchaseLineRequest request, int sortOrder)
    {
        var model = string.IsNullOrWhiteSpace(request.ModelName) ? string.Empty : ModelName.Clean(request.ModelName);
        if (ModelName.Key(model).Length == 0) throw new PurchasingException(400, "Every line needs a model name.");
        if (model.Length > ModelName.MaxLength) throw new PurchasingException(400, "The model name is too long.");
        var unitCost = decimal.Round(request.UnitCost, 2);
        var price = decimal.Round(request.Price, 2);
        var withBoardExtra = request.WithBoardExtra is decimal wb ? decimal.Round(wb, 2) : (decimal?)null;
        var aloneExtra = request.AloneExtra is decimal al ? decimal.Round(al, 2) : (decimal?)null;
        var lineTotal = PurchaseRules.LineTotal(request.Quantity, unitCost, price);
        if (withBoardExtra < 0 || aloneExtra < 0) throw new PurchasingException(400, "Price extras cannot be negative.");
        if (request.PartnerPercent is < 0 or > 100) throw new PurchasingException(400, "Partner percentage must be between 0 and 100.");
        if (request.PartnerPercent is not null && request.PartnerId is null)
            throw new PurchasingException(400, "Choose the financing partner for the partner percentage.");
        var serial = TextRules.Optional(request.SerialNumber, MaxSerialLength, "Serial number");
        if (serial is not null && request.Quantity != 1) throw new PurchasingException(400, "A serial number needs a quantity of 1.");
        return new PurchaseLine
        {
            Id = request.Id is Guid existingId && existingId != Guid.Empty ? existingId : Guid.CreateVersion7(),
            SortOrder = sortOrder,
            CategoryId = request.CategoryId,
            ProductId = request.ProductId,
            ModelName = model,
            Condition = ParseCondition(request.Condition),
            Quantity = request.Quantity,
            UnitCost = unitCost,
            LineTotal = lineTotal,
            Price = price,
            WithBoardExtra = withBoardExtra,
            AloneExtra = aloneExtra,
            SerialNumber = serial,
            PartnerPercent = request.PartnerPercent is decimal pp ? decimal.Round(pp, 2) : null,
            PartnerId = request.PartnerId,
            IsHidden = request.IsHidden,
            WarrantyLabel = TextRules.Optional(request.WarrantyLabel, MaxWarrantyLabelLength, "Warranty"),
            HasBox = request.HasBox,
            InternalNote = TextRules.Optional(request.InternalNote, MaxInternalNoteLength, "Internal note"),
            Specs = CleanSpecs(request.Specs),
            BrandId = request.BrandId,
            CopyPhotosFromItemId = request.CopyPhotosFromItemId
        };
    }

    private static string ParseCondition(string? condition) => condition?.Trim() switch
    {
        PurchaseCondition.New => PurchaseCondition.New,
        PurchaseCondition.Used => PurchaseCondition.Used,
        _ => throw new PurchasingException(400, "Condition must be New or Used.")
    };

    private static Dictionary<string, string> CleanSpecs(Dictionary<string, string>? specs)
    {
        var clean = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (key, value) in specs ?? [])
        {
            if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(value)) continue;
            if (key.Trim().Length > MaxSpecKeyLength || value.Trim().Length > MaxSpecValueLength)
                throw new PurchasingException(400, "A spec name or value is too long.");
            clean[key.Trim()] = value.Trim();
        }
        if (clean.Count > MaxSpecs) throw new PurchasingException(400, $"A line can have at most {MaxSpecs} specs.");
        return clean;
    }
}
