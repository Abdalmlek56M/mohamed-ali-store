using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Turns one intake line into new stock items with their units (codes from the MA sequence) and adds them to the context.
/// Used by purchase receipts and by "add a part that is not in stock" in the build editor.
/// </summary>
internal static class StockItemFactory
{
    public static async Task<List<StockItem>> CreateAsync(RetailDbContext db, ReceiptLine line, ReceiptSource source,
        Guid? receiptId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var condition = StockCondition.Parse(line.Condition);
        var modelName = StockItemRules.CleanModelName(line.ModelName);
        StockItemRules.ValidatePrices(line.Price, line.WithBoardExtra, line.AloneExtra);
        StockItemRules.ValidateWarranty(line.WarrantyLabel, line.WarrantyMonths);
        var specs = StockItemRules.CleanSpecs(line.Specs);
        var note = StockItemRules.CleanNote(line.InternalNote);
        if (line.AcquisitionCost < 0) throw new RetailException(400, "Acquisition cost cannot be negative.");
        await PartnerFinancing.EnsureAsync(db, line.PartnerId, line.PartnerPercentOverride, cancellationToken);
        var items = new List<StockItem>();
        var serialIndex = 0;
        foreach (var unitCount in StockItemRules.UnitsPerItem(condition, line.Quantity))
        {
            var item = new StockItem
            {
                Id = Guid.CreateVersion7(),
                Code = await db.NextCodeAsync(CodeSequence.StockItem, PublicCode.StockItem, cancellationToken),
                Condition = condition,
                CategoryId = line.CategoryId,
                BrandId = line.BrandId,
                ProductId = line.ProductId,
                ModelName = modelName,
                ModelKey = ModelName.Key(modelName),
                Price = line.Price,
                WithBoardExtra = line.WithBoardExtra,
                AloneExtra = line.AloneExtra,
                WarrantyLabel = line.WarrantyLabel?.Trim(),
                WarrantyMonths = line.WarrantyMonths,
                HasBox = line.HasBox,
                IsHidden = line.IsHidden,
                InternalNote = note,
                Specs = new Dictionary<string, string>(specs),
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            await StockItemSlugs.AssignAsync(db, item, cancellationToken);
            for (var index = 0; index < unitCount; index++)
            {
                var serial = ResolveSerial(line, serialIndex, unitCount == 1 && line.Quantity == 1);
                serialIndex++;
                item.Units.Add(new InventoryUnit
                {
                    Id = Guid.CreateVersion7(),
                    StockItemId = item.Id,
                    ProductId = line.ProductId,
                    Name = modelName,
                    Condition = condition,
                    SerialNumber = serial,
                    SourceName = source.SourceName?.Trim(),
                    SourceType = source.SourceType?.Trim(),
                    PurchaseKind = source.PurchaseKind?.Trim(),
                    PurchaseDate = source.PurchaseDate,
                    AcquisitionCost = line.AcquisitionCost,
                    PartnerPercentOverride = line.PartnerPercentOverride,
                    PartnerId = line.PartnerId,
                    Status = UnitStatus.Available,
                    ReceiptId = receiptId,
                    PurchaseLineId = line.PurchaseLineId,
                    ReceivedAtUtc = now,
                    CreatedAtUtc = now
                });
            }
            db.StockItems.Add(item);
            items.Add(item);
        }
        return items;
    }

    /// <summary>
    /// Appends units from an identical-lot <c>New</c> receipt line onto an already-created <see cref="StockItem"/>
    /// in the same purchase receipt (so 10 individually-serialized new CPUs share one storefront listing with quantity 10).
    /// </summary>
    public static async Task AppendUnitsToNewLotAsync(RetailDbContext db, StockItem lot, ReceiptLine line, ReceiptSource source,
        Guid? receiptId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (line.AcquisitionCost < 0) throw new RetailException(400, "Acquisition cost cannot be negative.");
        await PartnerFinancing.EnsureAsync(db, line.PartnerId, line.PartnerPercentOverride, cancellationToken);
        for (var index = 0; index < line.Quantity; index++)
            lot.Units.Add(new InventoryUnit
            {
                Id = Guid.CreateVersion7(),
                StockItemId = lot.Id,
                ProductId = line.ProductId,
                Name = lot.ModelName,
                Condition = lot.Condition,
                SerialNumber = ResolveSerial(line, index, line.Quantity == 1),
                SourceName = source.SourceName?.Trim(),
                SourceType = source.SourceType?.Trim(),
                PurchaseKind = source.PurchaseKind?.Trim(),
                PurchaseDate = source.PurchaseDate,
                AcquisitionCost = line.AcquisitionCost,
                PartnerPercentOverride = line.PartnerPercentOverride,
                PartnerId = line.PartnerId,
                Status = UnitStatus.Available,
                ReceiptId = receiptId,
                PurchaseLineId = line.PurchaseLineId,
                ReceivedAtUtc = now,
                CreatedAtUtc = now
            });
    }

    private static string? ResolveSerial(ReceiptLine line, int index, bool allowSingleFallback)
    {
        if (line.SerialNumbers is { Count: > 0 } list)
        {
            if (index >= list.Count) return null;
            var candidate = list[index]?.Trim();
            return string.IsNullOrEmpty(candidate) ? null : candidate;
        }
        return allowSingleFallback ? (string.IsNullOrWhiteSpace(line.SerialNumber) ? null : line.SerialNumber.Trim()) : null;
    }
}
