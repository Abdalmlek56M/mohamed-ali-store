using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Back-office stock items: search and paging, editing, hiding, photos and model-name suggestions.</summary>
public sealed class StockItemAdminService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider,
    IPriceOptionSource? priceOptions = null, IPriceLabelSource? priceLabels = null)
{
    private async Task<(PriceOptionRule Options, PriceLabelRule Labels)> LoadPricingRulesAsync(CancellationToken cancellationToken) =>
        (priceOptions is null ? PriceOptionRule.Open : await priceOptions.LoadFreshAsync(cancellationToken),
         priceLabels is null ? PriceLabelRule.Empty : await priceLabels.LoadFreshAsync(cancellationToken));
    private const int MaxVisibilityIds = 200;
    private const int MinSuggestionKeyLength = 2;
    private const int MaxSuggestions = 10;
    private const int SuggestionCandidates = 1000;

    public async Task<PagedResult<StockItemAdminView>> ListAsync(StockItemQuery query, bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = db.StockItems.AsNoTracking().Matching(query.Search, includeSerials);
        if (!string.IsNullOrWhiteSpace(query.Condition))
        {
            var condition = StockCondition.Parse(query.Condition);
            items = items.Where(item => item.Condition == condition);
        }
        if (query.CategoryId is Guid categoryId) items = items.Where(item => item.CategoryId == categoryId);
        if (query.Hidden is bool hidden) items = items.Where(item => item.IsHidden == hidden);
        if (query.InStock is bool inStock)
            items = items.Where(item => item.Units.Any(unit => unit.Status == UnitStatus.Available) == inStock);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);
        var total = await items.CountAsync(cancellationToken);
        var rows = await items.Include(item => item.Units).OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).AsSplitQuery().ToListAsync(cancellationToken);
        var now = timeProvider.GetUtcNow();
        var builds = await StockItemMapping.BuildsOfAsync(db, rows, cancellationToken);
        var (optionRule, labelRule) = await LoadPricingRulesAsync(cancellationToken);
        return new PagedResult<StockItemAdminView>(rows.Select(item => StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials, builds, optionRule, labelRule)).ToList(),
            page, pageSize, total);
    }

    public async Task<StockItemAdminView> GetAsync(Guid id, bool includeCosts, bool includeSerials, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.AsNoTracking().Include(row => row.Units)
            .SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        var (optionRule, labelRule) = await LoadPricingRulesAsync(cancellationToken);
        return StockItemMapping.ToAdminView(item, timeProvider.GetUtcNow(), includeCosts, includeSerials, await StockItemMapping.BuildsOfAsync(db, [item], cancellationToken), optionRule, labelRule);
    }

    /// <summary>Adds more new pieces to an item already in stock (same code, same page) with optional per-unit serials. A used item is one piece, so it cannot be restocked.</summary>
    public async Task<StockItemAdminView> RestockAsync(Guid id, RestockRequest request, bool includeCosts = false, bool includeSerials = false,
        CancellationToken cancellationToken = default)
    {
        if (request.Quantity is < 1 or > StockItemRules.MaxQuantity)
            throw new RetailException(400, $"Quantity must be between 1 and {StockItemRules.MaxQuantity}.");
        if (request.UnitCost < 0) throw new RetailException(400, "Acquisition cost cannot be negative.");
        StockItemRules.ValidateMaxDisplayedCount(request.MaxDisplayedCount);
        var source = StockItemRules.CleanNote(request.Source);
        var serials = CleanBatchSerials(request.SerialNumbers, request.Quantity);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM stock_items WHERE id = {id} FOR UPDATE", cancellationToken);
            var item = await db.StockItems.Include(row => row.Units)
                .SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
            if (item.Condition == StockCondition.Used)
                throw new RetailException(409, "A used item is a single piece. Receive another used piece as a new item.");
            var nonEmptySerials = serials.Where(s => s is not null).Select(s => s!.ToLowerInvariant()).ToList();
            if (nonEmptySerials.Count > 0)
            {
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74829107)", cancellationToken);
                var conflict = await db.Units.AsNoTracking()
                    .Where(u => u.SerialNumber != null && nonEmptySerials.Contains(u.SerialNumber.ToLower()))
                    .Select(u => u.SerialNumber)
                    .FirstOrDefaultAsync(cancellationToken);
                if (conflict is not null)
                    throw new RetailException(409, $"Serial number '{conflict}' is already registered on another unit.");
            }
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            for (var index = 0; index < request.Quantity; index++)
                item.Units.Add(new InventoryUnit
                {
                    Id = Guid.CreateVersion7(),
                    StockItemId = item.Id,
                    ProductId = item.ProductId,
                    Name = item.ModelName,
                    Condition = item.Condition,
                    SerialNumber = index < serials.Count ? serials[index] : null,
                    SourceName = source,
                    AcquisitionCost = request.UnitCost,
                    Status = UnitStatus.Available,
                    ReceivedAtUtc = now,
                    CreatedAtUtc = now
                });
            if (request.MaxDisplayedCount is { } cap) item.MaxDisplayedCount = cap;
            Touch(item);
            await SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            var (optionRule, labelRule) = await LoadPricingRulesAsync(cancellationToken);
            return StockItemMapping.ToAdminView(item, now, includeCosts, includeSerials, await StockItemMapping.BuildsOfAsync(db, [item], cancellationToken), optionRule, labelRule);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>
    /// Assigns, updates, or clears the serial number of one inventory unit.
    /// Permitted for available/assembled/pending-inspection units and for units reserved on pre-delivery orders (Confirmed/Preparing/Shipped with no invoice yet);
    /// rejected once the unit's order is delivered/invoiced or the unit is returned/scrapped.
    /// </summary>
    public async Task<UnitView> SetUnitSerialAsync(Guid unitId, UnitSerialRequest request, bool includeCosts, bool includeSerials,
        CancellationToken cancellationToken = default)
    {
        var serial = string.IsNullOrWhiteSpace(request.SerialNumber) ? null : request.SerialNumber.Trim();
        if (serial is not null)
        {
            if (serial.Length > StockItemRules.MaxSerialLength)
                throw new RetailException(400, "Serial number must be at most 64 characters.");
            if (serial.Any(char.IsControl))
                throw new RetailException(400, "Serial number contains invalid control characters.");
        }
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (serial is not null)
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74829107)", cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM inventory_units WHERE id = {unitId} FOR UPDATE", cancellationToken);
            var unit = await db.Units.Include(u => u.StockItem)
                .SingleOrDefaultAsync(u => u.Id == unitId, cancellationToken) ?? throw new RetailException(404, "The unit was not found.");
            if (unit.Status is UnitStatus.Returned or UnitStatus.Scrapped)
                throw new RetailException(409, "Serial number cannot be changed once a unit is sold, returned, or scrapped.");
            if (unit.Status == UnitStatus.Sold)
            {
                var latestOrder = await db.OrderItemComponents.AsNoTracking()
                    .Where(c => c.UnitId == unitId
                        && c.OrderItem.Order.Status != OrderStatus.Cancelled
                        && !db.OrderReturns.Any(r => r.OrderItemId == c.OrderItemId && r.UnitId == c.UnitId && r.Status == ReturnStatus.Inspected))
                    .OrderByDescending(c => c.SerialSnapshotCapturedAtUtc == null)
                    .ThenByDescending(c => c.Id)
                    .Select(c => new
                    {
                        c.OrderItem.OrderId,
                        OrderStatus = c.OrderItem.Order.Status,
                        c.SerialSnapshotCapturedAtUtc
                    })
                    .FirstOrDefaultAsync(cancellationToken);
                var hasInvoice = latestOrder is not null
                    && await db.Invoices.AsNoTracking().AnyAsync(inv => inv.OrderId == latestOrder.OrderId, cancellationToken);
                var editablePreDelivery = latestOrder is not null
                    && !hasInvoice
                    && latestOrder.SerialSnapshotCapturedAtUtc is null
                    && latestOrder.OrderStatus is OrderStatus.Confirmed or OrderStatus.Preparing or OrderStatus.Shipped;
                if (!editablePreDelivery)
                    throw new RetailException(409, "Serial number cannot be changed once a unit is sold, returned, or scrapped.");
            }
            if (serial is not null)
            {
                var lower = serial.ToLowerInvariant();
                var exists = await db.Units.AsNoTracking()
                    .AnyAsync(u => u.Id != unitId && u.SerialNumber != null && u.SerialNumber.ToLower() == lower, cancellationToken);
                if (exists)
                    throw new RetailException(409, $"Serial number '{serial}' is already registered on another unit.");
            }
            unit.SerialNumber = serial;
            unit.RowVersion++;
            Touch(unit.StockItem);
            await SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return InventoryUnitService.MapUnit(unit, includeCosts, includeSerials);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static List<string?> CleanBatchSerials(IReadOnlyList<string>? raw, int quantity)
    {
        if (raw is null || raw.Count == 0) return [];
        if (raw.Count > quantity)
            throw new RetailException(400, $"Cannot supply {raw.Count} serial numbers for a quantity of {quantity}.");
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var cleaned = new List<string?>(raw.Count);
        foreach (var entry in raw)
        {
            var value = string.IsNullOrWhiteSpace(entry) ? null : entry.Trim();
            if (value is not null)
            {
                if (value.Length > StockItemRules.MaxSerialLength) throw new RetailException(400, "Each serial number must be at most 64 characters.");
                if (value.Any(char.IsControl)) throw new RetailException(400, "Serial number contains invalid control characters.");
                if (!seen.Add(value)) throw new RetailException(400, $"Duplicate serial number '{value}' in batch.");
            }
            cleaned.Add(value);
        }
        return cleaned;
    }

    public async Task<StockItemAdminView> UpdateAsync(Guid id, StockItemUpdate request, bool includeCosts = false,
        bool includeSerials = false, CancellationToken cancellationToken = default)
    {
        var modelName = StockItemRules.CleanModelName(request.ModelName);
        StockItemRules.ValidatePrices(request.Price, request.WithBoardExtra, request.AloneExtra);
        StockItemRules.ValidateWarranty(request.WarrantyLabel, request.WarrantyMonths);
        StockItemRules.ValidatePriceOptions(request.PriceOptions);
        StockItemRules.ValidateMaxDisplayedCount(request.MaxDisplayedCount);
        var cleanedPriceLabels = StockItemRules.CleanPriceLabels(request.PriceLabels);
        var specs = StockItemRules.CleanSpecs(request.Specs);
        var note = StockItemRules.CleanNote(request.InternalNote);
        var description = StockItemRules.CleanDescription(request.Description, "description");
        var descriptionEn = StockItemRules.CleanDescription(request.DescriptionEn, "descriptionEn");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.Include(row => row.Units)
            .SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        if (item.RowVersion != request.RowVersion) throw ChangedByAnotherUser();
        item.ModelName = modelName;
        item.ModelKey = ModelName.Key(modelName);
        await StockItemSlugs.AssignAsync(db, item, cancellationToken);
        item.CategoryId = request.CategoryId;
        item.BrandId = request.BrandId;
        item.ProductId = request.ProductId;
        item.Price = request.Price;
        item.WithBoardExtra = request.WithBoardExtra;
        item.AloneExtra = request.AloneExtra;
        item.OffersAlone = request.PriceOptions?.Alone;
        item.OffersWithBoard = request.PriceOptions?.WithBoard;
        item.OffersInBuild = request.PriceOptions?.InBuild;
        item.PriceLabels = cleanedPriceLabels;
        item.WarrantyLabel = string.IsNullOrWhiteSpace(request.WarrantyLabel) ? null : request.WarrantyLabel.Trim();
        item.WarrantyMonths = item.WarrantyLabel is null ? null : request.WarrantyMonths;
        item.HasBox = request.HasBox;
        item.ExcludedFromStockValue = request.ExcludedFromStockValue;
        item.IsHidden = request.IsHidden;
        item.MaxDisplayedCount = request.MaxDisplayedCount;
        var publishAt = request.PublishAtUtc?.ToUniversalTime();
        var unpublishAt = request.UnpublishAtUtc?.ToUniversalTime();
        if (publishAt is not null && unpublishAt is not null && unpublishAt <= publishAt)
            throw new RetailException(400, "Unpublish time must be after publish time.");
        item.PublishAtUtc = publishAt;
        item.UnpublishAtUtc = unpublishAt;
        item.InternalNote = note;
        item.Specs = specs;
        item.Description = description;
        item.DescriptionEn = descriptionEn;
        foreach (var unit in item.Units)
        {
            var changed = false;
            if (unit.ProductId != request.ProductId)
            {
                unit.ProductId = request.ProductId;
                changed = true;
            }
            if (unit.Status is UnitStatus.Available or UnitStatus.InAssembly && unit.Name != modelName)
            {
                unit.Name = modelName;
                changed = true;
            }
            if (changed) unit.RowVersion++;
        }
        Touch(item);
        await SaveAsync(db, cancellationToken);
        var (optionRule, labelRule) = await LoadPricingRulesAsync(cancellationToken);
        return StockItemMapping.ToAdminView(item, timeProvider.GetUtcNow(), includeCosts, includeSerials, await StockItemMapping.BuildsOfAsync(db, [item], cancellationToken), optionRule, labelRule);
    }

    public async Task<int> SetVisibilityAsync(StockVisibilityRequest request, CancellationToken cancellationToken = default)
    {
        var ids = request.Ids.Distinct().ToList();
        if (ids.Count is < 1 or > MaxVisibilityIds)
            throw new RetailException(400, $"Choose between 1 and {MaxVisibilityIds} items.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = await db.StockItems.Where(item => ids.Contains(item.Id)).ToListAsync(cancellationToken);
        if (items.Count != ids.Count) throw new RetailException(404, "Some items were not found.");
        foreach (var item in items)
        {
            item.IsHidden = request.Hidden;
            Touch(item);
        }
        await SaveAsync(db, cancellationToken);
        return items.Count;
    }

    public async Task<IReadOnlyList<StockItemPhoto>> AddPhotoAsync(Guid id, StockItemPhoto photo, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        if (item.Photos.Count >= StockItemRules.MaxPhotos)
            throw new RetailException(409, $"An item can have at most {StockItemRules.MaxPhotos} photos.");
        item.Photos = [.. item.Photos, photo];
        Touch(item);
        await SaveAsync(db, cancellationToken);
        return item.Photos;
    }

    /// <summary>The item's photos, or none when there is no such item (a copy source that is gone copies nothing).</summary>
    public async Task<IReadOnlyList<StockItemPhoto>> FindPhotosAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var photos = await db.StockItems.AsNoTracking().Where(item => item.Id == id).Select(item => item.Photos).SingleOrDefaultAsync(cancellationToken);
        return photos ?? [];
    }

    public async Task<IReadOnlyList<OwnedPhoto>> ListPhotosAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.StockItems.AsNoTracking().Where(item => item.PhotoCount > 0)
            .Select(item => new { item.Id, item.Photos }).ToListAsync(cancellationToken);
        return rows.SelectMany(row => row.Photos.Select(photo => new OwnedPhoto(row.Id, photo))).ToList();
    }

    /// <summary>Swaps one photo for a re-rendered one in place; false when the old photo is no longer on the item (removed meanwhile).</summary>
    public async Task<bool> ReplacePhotoAsync(Guid id, string oldStorageKey, StockItemPhoto replacement, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.SingleOrDefaultAsync(row => row.Id == id, cancellationToken);
        var index = item?.Photos.FindIndex(entry => entry.StorageKey == oldStorageKey) ?? -1;
        if (item is null || index < 0) return false;
        item.Photos = item.Photos.Select((entry, position) => position == index ? replacement : entry).ToList();
        Touch(item);
        await SaveAsync(db, cancellationToken);
        return true;
    }

    /// <summary>Puts the photos in the given order (the first is the main photo); the keys must be exactly the item's photos.</summary>
    public async Task<IReadOnlyList<StockItemPhoto>> ReorderPhotosAsync(Guid id, IReadOnlyList<string>? storageKeys, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        item.Photos = PhotoOrder.Apply(item.Photos, storageKeys);
        Touch(item);
        await SaveAsync(db, cancellationToken);
        return item.Photos;
    }

    /// <summary>Updates alt text and real-condition-photo flag on one existing photo.</summary>
    public async Task<IReadOnlyList<StockItemPhoto>> UpdatePhotoMetaAsync(
        Guid id, string storageKey, string? altText, bool? isRealConditionPhoto, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        var index = item.Photos.FindIndex(entry => entry.StorageKey == storageKey);
        if (index < 0) throw new RetailException(404, "The photo was not found.");
        var cleanAlt = string.IsNullOrWhiteSpace(altText) ? null : altText.Trim();
        if (cleanAlt is { Length: > 240 })
            throw new RetailException(400, "Photo alt text must be at most 240 characters.");
        var existing = item.Photos[index];
        var updated = existing with
        {
            AltText = altText is null ? existing.AltText : cleanAlt,
            IsRealConditionPhoto = isRealConditionPhoto ?? existing.IsRealConditionPhoto
        };
        item.Photos = item.Photos.Select((entry, pos) => pos == index ? updated : entry).ToList();
        Touch(item);
        await SaveAsync(db, cancellationToken);
        return item.Photos;
    }

    /// <summary>Removes the photo from the item and returns it, so the caller can delete the stored files.</summary>
    public async Task<StockItemPhoto> RemovePhotoAsync(Guid id, string storageKey, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var item = await db.StockItems.SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw ItemNotFound();
        var photo = item.Photos.FirstOrDefault(entry => entry.StorageKey == storageKey)
            ?? throw new RetailException(404, "The photo was not found.");
        item.Photos = item.Photos.Where(entry => entry != photo).ToList();
        Touch(item);
        await SaveAsync(db, cancellationToken);
        return photo;
    }

    /// <summary>Model names already in stock that match what the owner is typing, spellings grouped by model key.</summary>
    public async Task<IReadOnlyList<ModelNameSuggestion>> SuggestModelsAsync(string? text, Guid? categoryId, CancellationToken cancellationToken = default)
    {
        var key = ModelName.Key(text ?? string.Empty);
        if (key.Length < MinSuggestionKeyLength) return [];
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var pattern = $"%{key}%";
        var items = db.StockItems.AsNoTracking().Where(item => EF.Functions.Like(item.ModelKey, pattern));
        if (categoryId is Guid category) items = items.Where(item => item.CategoryId == category);
        var candidates = await items.OrderByDescending(item => item.CreatedAtUtc).Take(SuggestionCandidates)
            .Select(item => new StockItemTemplate(item.Id, item.Code, item.ModelName, item.CategoryId, item.BrandId, item.ProductId, item.Specs,
                item.PhotoCount))
            .ToListAsync(cancellationToken);
        return candidates.GroupBy(item => ModelName.Key(item.ModelName))
            .Select(group => new ModelNameSuggestion(
                group.GroupBy(item => item.ModelName).OrderByDescending(spelling => spelling.Count()).First().Key,
                group.Select(item => item.CategoryId).FirstOrDefault(value => value is not null),
                group.Select(item => item.ProductId).FirstOrDefault(value => value is not null),
                group.Count(),
                StockItemRules.PickTemplate(group)))
            .OrderByDescending(suggestion => suggestion.ItemCount).ThenBy(suggestion => suggestion.ModelName, StringComparer.Ordinal)
            .Take(MaxSuggestions).ToList();
    }

    private void Touch(StockItem item)
    {
        item.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        item.RowVersion++;
    }

    private static async Task SaveAsync(RetailDbContext db, CancellationToken cancellationToken)
    {
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { throw ChangedByAnotherUser(); }
    }

    private static RetailException ItemNotFound() => new(404, "The item was not found.");
    private static RetailException ChangedByAnotherUser() => new(409, "The item was changed by another user.");
}
