using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Builds (assemblies): create from available units, edit the build card (usage, sell mode, warranty, copies,
/// "suitable for", photos), allocation percentages, publish, disassemble and the storefront list.
/// Part changes live in <see cref="AssemblyPartService"/>.
/// </summary>
public sealed class AssemblyService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public async Task<IReadOnlyList<AssemblyView>> ListAssembliesAsync(bool includeCosts = true, bool includeSerials = false,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Assemblies.AsNoTracking().WithUnits()
            .OrderByDescending(a => a.UpdatedAtUtc).ToListAsync(cancellationToken);
        return rows.Select(assembly => AssemblyMapping.ToView(assembly, includeCosts, includeSerials)).ToList();
    }

    public async Task<AssemblyView> GetAsync(Guid id, bool includeCosts, CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await db.Assemblies.AsNoTracking().WithUnits().SingleOrDefaultAsync(a => a.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Assembly was not found.");
        return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
    }

    public async Task<AssemblyView> CreateAssemblyAsync(AssemblyCreateRequest request, bool includeCosts = true, CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) throw new RetailException(400, "Assembly name is required.");
        var unitIds = request.UnitIds?.Distinct().ToList() ?? [];
        // A draft may start empty: its parts can be new pieces that are not in stock yet (round 3, slice J); publishing still needs parts.
        if (unitIds.Count > AssemblyRules.MaxParts)
            throw new RetailException(400, $"An assembly can have at most {AssemblyRules.MaxParts} units.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var assembly = new Assembly
            {
                Id = Guid.CreateVersion7(), Code = await db.NextCodeAsync(CodeSequence.Assembly, PublicCode.Build, cancellationToken),
                Name = request.Name.Trim(), Status = AssemblyStatus.Draft, CreatedAtUtc = now, UpdatedAtUtc = now
            };
            var claimed = await db.Units.Include(unit => unit.StockItem)
                .Where(unit => unitIds.Contains(unit.Id) && unit.Status == UnitStatus.Available)
                .ToListAsync(cancellationToken);
            if (claimed.Count != unitIds.Count) throw new RetailException(409, "Some selected units are no longer available.");
            foreach (var unit in claimed) AssemblyEditing.Link(assembly, unit, 0m);
            AssemblyEditing.ResetAllocations(assembly);
            // The starting sale price is the parts' in-build prices added up; the owner can change it on the build card.
            assembly.SalePrice = decimal.Round(assembly.Units.Sum(link => link.PartPrice), 2);
            db.Assemblies.Add(assembly);
            await AssemblyEditing.SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    /// <summary>Replaces the build card. A warranty label (resolved from the settings list) applies to every part without an override.</summary>
    public async Task<AssemblyView> UpdateAssemblyAsync(Guid id, AssemblyUpdateRequest request, bool includeCosts = true,
        CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        if (request.SalePrice < 0) throw new RetailException(400, "Sale price cannot be negative.");
        var usage = AssemblyUsage.Parse(request.Usage);
        var sellMode = AssemblySellMode.Parse(request.SellMode);
        var requestedStockMode = request.StockMode is null ? null : AssemblyStockMode.Parse(request.StockMode);
        StockItemRules.ValidateWarranty(request.WarrantyLabel, request.WarrantyMonths);
        AssemblyRules.ValidateCopies(request.Copies);
        var suitableForAr = AssemblyRules.CleanSuitableFor(request.SuitableForAr);
        var suitableForEn = AssemblyRules.CleanSuitableFor(request.SuitableForEn);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var assembly = await AssemblyEditing.LoadEditableAsync(db, id, request.RowVersion, cancellationToken);
            var targetStockMode = requestedStockMode ?? assembly.StockMode;
            if (assembly.Status == AssemblyStatus.Published && request.SalePrice <= 0)
                throw new RetailException(400, "A sale price is required before publishing.");
            if (assembly.Status == AssemblyStatus.Published && assembly.StockMode == AssemblyStockMode.DisplayOnly && targetStockMode == AssemblyStockMode.Reserved)
                throw new RetailException(409, "Unpublish the build before switching from display-only to reserved stock mode.");
            if (assembly.StockMode == AssemblyStockMode.Reserved && targetStockMode == AssemblyStockMode.DisplayOnly && assembly.Units.Count > 0)
            {
                // Release reserved physical units back to available stock and preserve them as stock-linked planned parts.
                var converted = assembly.Units.OrderBy(link => link.UnitId).Select(link =>
                {
                    var item = link.Unit.StockItem;
                    return new PlannedPart(Guid.CreateVersion7(), link.Unit.Name, item.CategoryId, item.BrandId, link.PartPrice, item.Id, item.Code);
                }).ToList();
                foreach (var link in assembly.Units.ToList())
                {
                    link.Unit.Status = UnitStatus.Available;
                    link.Unit.AssemblyId = null;
                    link.Unit.RowVersion++;
                    AssemblyEditing.Unlink(db, assembly, link);
                }
                assembly.PlannedParts = [.. assembly.PlannedParts, .. converted];
            }
            if (targetStockMode == AssemblyStockMode.DisplayOnly)
            {
                if (assembly.Status == AssemblyStatus.Published)
                    AssemblyRules.EnsureDisplayPartsLinked(assembly);
                // Display-only builds are sold whole (from available stock on order confirmation), not split by locked unit.
                sellMode = AssemblySellMode.Full;
            }
            if (!string.IsNullOrWhiteSpace(request.Name)) assembly.Name = request.Name.Trim();
            assembly.PublicTitleAr = request.PublicTitleAr?.Trim(); assembly.PublicTitleEn = request.PublicTitleEn?.Trim();
            assembly.SalePrice = request.SalePrice;
            assembly.Usage = usage;
            assembly.SellMode = sellMode;
            assembly.StockMode = targetStockMode;
            assembly.WarrantyLabel = string.IsNullOrWhiteSpace(request.WarrantyLabel) ? null : request.WarrantyLabel.Trim();
            assembly.WarrantyMonths = assembly.WarrantyLabel is null ? null : request.WarrantyMonths;
            assembly.Copies = request.Copies;
            assembly.SuitableForAr = suitableForAr;
            assembly.SuitableForEn = suitableForEn;
            var publishAt = request.PublishAtUtc?.ToUniversalTime();
            var unpublishAt = request.UnpublishAtUtc?.ToUniversalTime();
            if (publishAt is not null && unpublishAt is not null && unpublishAt <= publishAt)
                throw new RetailException(400, "Unpublish time must be after publish time.");
            assembly.PublishAtUtc = publishAt;
            assembly.UnpublishAtUtc = unpublishAt;
            AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
            await AssemblyEditing.SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<AssemblyView> SetAssemblyAllocationsAsync(Guid id, AssemblyAllocationRequest request, bool includeCosts = true, CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await AssemblyEditing.LoadEditableAsync(db, id, request.RowVersion, cancellationToken);
        var inputs = request.Allocations?.ToList() ?? [];
        if (inputs.Count != assembly.Units.Count || inputs.Select(item => item.UnitId).Distinct().Count() != inputs.Count)
            throw new RetailException(400, "Provide one allocation row for every component.");
        if (inputs.Any(item => item.Percent is < 0 or > 100))
            throw new RetailException(400, "Each allocation percent must be between 0 and 100.");
        if (!AllocationMath.SumsToHundred(inputs.Select(item => item.Percent)))
            throw new RetailException(400, "Allocation percentages must sum to 100.");
        foreach (var link in assembly.Units)
        {
            var input = inputs.SingleOrDefault(item => item.UnitId == link.UnitId)
                ?? throw new RetailException(400, "An allocation row refers to a unit outside this assembly.");
            link.AllocationPercent = decimal.Round(input.Percent, 2);
        }
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
    }

    public async Task<AssemblyView> SetAssemblyPublishedAsync(Guid id, bool published, long rowVersion, bool includeCosts = true, CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await AssemblyEditing.LoadEditableAsync(db, id, rowVersion, cancellationToken);
        if (published && assembly.SalePrice <= 0) throw new RetailException(400, "A sale price is required before publishing.");
        if (published)
        {
            if (assembly.StockMode == AssemblyStockMode.DisplayOnly)
            {
                AssemblyRules.EnsureDisplayPartsLinked(assembly);
                var ids = assembly.PlannedParts.Select(part => part.StockItemId!.Value).Distinct().ToList();
                var existing = await db.StockItems.AsNoTracking().CountAsync(item => ids.Contains(item.Id), cancellationToken);
                if (existing != ids.Count)
                    throw new RetailException(400, "One or more linked stock items no longer exist.");
            }
            else
            {
                AssemblyRules.EnsureNoPlannedParts(assembly);
                if (assembly.Units.Count == 0 || !AllocationMath.SumsToHundred(assembly.Units.Select(link => link.AllocationPercent)))
                    throw new RetailException(400, "Component allocations must sum to 100 before publishing.");
            }
        }
        assembly.Status = published ? AssemblyStatus.Published : AssemblyStatus.Draft;
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
    }

    public async Task<AssemblyView> DisassembleAsync(Guid id, long rowVersion, bool includeCosts = true, CancellationToken cancellationToken = default, bool includeSerials = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var assembly = await AssemblyEditing.LoadEditableAsync(db, id, rowVersion, cancellationToken);
            foreach (var link in assembly.Units.ToList())
            {
                link.Unit.Status = UnitStatus.Available; link.Unit.AssemblyId = null; link.Unit.RowVersion++;
                AssemblyEditing.Unlink(db, assembly, link);
            }
            assembly.Status = AssemblyStatus.Disassembled;
            AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
            await AssemblyEditing.SaveAsync(db, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return AssemblyMapping.ToView(assembly, includeCosts, includeSerials);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<IReadOnlyList<StockItemPhoto>> AddPhotoAsync(Guid id, StockItemPhoto photo, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await LoadForPhotosAsync(db, id, cancellationToken);
        if (assembly.Photos.Count >= StockItemRules.MaxPhotos)
            throw new RetailException(409, $"A build can have at most {StockItemRules.MaxPhotos} photos.");
        assembly.Photos = [.. assembly.Photos, photo];
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return assembly.Photos;
    }

    public async Task<IReadOnlyList<OwnedPhoto>> ListPhotosAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Assemblies.AsNoTracking().Select(build => new { build.Id, build.Photos }).ToListAsync(cancellationToken);
        return rows.SelectMany(row => row.Photos.Select(photo => new OwnedPhoto(row.Id, photo))).ToList();
    }

    /// <summary>Swaps one photo for a re-rendered one in place; false when the old photo is no longer on the build (removed meanwhile).</summary>
    public async Task<bool> ReplacePhotoAsync(Guid id, string oldStorageKey, StockItemPhoto replacement, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await db.Assemblies.SingleOrDefaultAsync(row => row.Id == id, cancellationToken);
        var index = assembly?.Photos.FindIndex(entry => entry.StorageKey == oldStorageKey) ?? -1;
        if (assembly is null || index < 0) return false;
        assembly.Photos = assembly.Photos.Select((entry, position) => position == index ? replacement : entry).ToList();
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return true;
    }

    /// <summary>Puts the photos in the given order (the first is the main photo); the keys must be exactly the build's photos.</summary>
    public async Task<IReadOnlyList<StockItemPhoto>> ReorderPhotosAsync(Guid id, IReadOnlyList<string>? storageKeys, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await LoadForPhotosAsync(db, id, cancellationToken);
        assembly.Photos = PhotoOrder.Apply(assembly.Photos, storageKeys);
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return assembly.Photos;
    }

    /// <summary>Updates alt text and real-condition-photo flag on one existing build photo.</summary>
    public async Task<IReadOnlyList<StockItemPhoto>> UpdatePhotoMetaAsync(
        Guid id, string storageKey, string? altText, bool? isRealConditionPhoto, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await LoadForPhotosAsync(db, id, cancellationToken);
        var index = assembly.Photos.FindIndex(entry => entry.StorageKey == storageKey);
        if (index < 0) throw new RetailException(404, "The photo was not found.");
        var cleanAlt = string.IsNullOrWhiteSpace(altText) ? null : altText.Trim();
        if (cleanAlt is { Length: > 240 })
            throw new RetailException(400, "Photo alt text must be at most 240 characters.");
        var existing = assembly.Photos[index];
        var updated = existing with
        {
            AltText = altText is null ? existing.AltText : cleanAlt,
            IsRealConditionPhoto = isRealConditionPhoto ?? existing.IsRealConditionPhoto
        };
        assembly.Photos = assembly.Photos.Select((entry, pos) => pos == index ? updated : entry).ToList();
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return assembly.Photos;
    }

    /// <summary>Removes the photo from the build and returns it, so the caller can delete the stored files.</summary>
    public async Task<StockItemPhoto> RemovePhotoAsync(Guid id, string storageKey, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var assembly = await LoadForPhotosAsync(db, id, cancellationToken);
        var photo = assembly.Photos.FirstOrDefault(entry => entry.StorageKey == storageKey)
            ?? throw new RetailException(404, "The photo was not found.");
        assembly.Photos = assembly.Photos.Where(entry => entry != photo).ToList();
        AssemblyEditing.Touch(assembly, timeProvider.GetUtcNow().ToUniversalTime());
        await AssemblyEditing.SaveAsync(db, cancellationToken);
        return photo;
    }

    /// <summary>Published builds for the storefront, filtered by usage, budget and active schedule window.</summary>
    public async Task<IReadOnlyList<AssemblyPublicView>> ListPublishedAssembliesAsync(AssemblyStoreQuery? query = null,
        CancellationToken cancellationToken = default, bool includeScheduled = false)
    {
        query ??= new AssemblyStoreQuery();
        var usage = AssemblyUsage.Parse(query.Usage);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var builds = db.Assemblies.AsNoTracking().WithUnits().Where(a => a.Status == AssemblyStatus.Published);
        if (!includeScheduled)
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            builds = builds.Where(a => (a.PublishAtUtc == null || a.PublishAtUtc <= now) &&
                                       (a.UnpublishAtUtc == null || a.UnpublishAtUtc > now));
        }
        if (usage is not null) builds = builds.Where(a => a.Usage == usage);
        if (query.MinPrice is decimal min) builds = builds.Where(a => a.SalePrice >= min);
        if (query.MaxPrice is decimal max) builds = builds.Where(a => a.SalePrice <= max);
        var rows = await builds.OrderByDescending(a => a.UpdatedAtUtc).AsSplitQuery().ToListAsync(cancellationToken);
        return await ProjectPublicViewsAsync(db, rows, hideUnavailableDisplayOnly: !includeScheduled, cancellationToken);
    }

    /// <summary>One published build by its public code (<c>BLD-07</c>); unknown, draft or sold builds are 404.</summary>
    public async Task<AssemblyPublicView> GetPublishedAssemblyAsync(string code, CancellationToken cancellationToken = default, bool includeScheduled = false)
    {
        if (!PublicCode.TryNormalize(code, PublicCode.Build, out var normalized)) throw BuildNotFound();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.Assemblies.AsNoTracking().WithUnits().AsSplitQuery()
            .Where(a => a.Status == AssemblyStatus.Published && a.Code == normalized);
        if (!includeScheduled)
        {
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            query = query.Where(a => (a.PublishAtUtc == null || a.PublishAtUtc <= now) &&
                                     (a.UnpublishAtUtc == null || a.UnpublishAtUtc > now));
        }
        var build = await query.SingleOrDefaultAsync(cancellationToken) ?? throw BuildNotFound();
        return (await ProjectPublicViewsAsync(db, [build], hideUnavailableDisplayOnly: false, cancellationToken))[0];
    }

    /// <summary>The published builds with these codes, in the order of the codes (draft, sold or unknown codes are simply missing).</summary>
    public async Task<IReadOnlyList<AssemblyPublicView>> GetPublishedAssembliesAsync(IReadOnlyCollection<string> codes,
        CancellationToken cancellationToken = default)
    {
        if (codes.Count == 0) return [];
        var wanted = codes.ToArray();
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Assemblies.AsNoTracking().WithUnits()
            .Where(a => a.Status == AssemblyStatus.Published && wanted.Contains(a.Code)
                && (a.PublishAtUtc == null || a.PublishAtUtc <= now)
                && (a.UnpublishAtUtc == null || a.UnpublishAtUtc > now))
            .AsSplitQuery().ToListAsync(cancellationToken);
        var projected = await ProjectPublicViewsAsync(db, rows, hideUnavailableDisplayOnly: false, cancellationToken);
        var byCode = projected.ToDictionary(a => a.Code);
        return [.. wanted.Where(byCode.ContainsKey).Select(code => byCode[code])];
    }

    /// <summary>Projects assemblies to public views, resolving live stock availability and part details for DisplayOnly builds in one batch.</summary>
    private static async Task<IReadOnlyList<AssemblyPublicView>> ProjectPublicViewsAsync(
        RetailDbContext db, IReadOnlyList<Assembly> rows, bool hideUnavailableDisplayOnly, CancellationToken cancellationToken)
    {
        var displayBuilds = rows.Where(a => a.StockMode == AssemblyStockMode.DisplayOnly).ToList();
        if (displayBuilds.Count == 0)
            return rows.Select(a => AssemblyMapping.ToPublicView(a)).ToList();

        var stockItemIds = displayBuilds
            .SelectMany(a => a.PlannedParts)
            .Where(p => p.StockItemId is not null)
            .Select(p => p.StockItemId!.Value)
            .Distinct()
            .ToList();

        var stockItems = stockItemIds.Count == 0
            ? new Dictionary<Guid, StockItem>()
            : await db.StockItems.AsNoTracking().Where(s => stockItemIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);

        var rawAvailableCounts = stockItemIds.Count == 0
            ? new Dictionary<Guid, int>()
            : await db.Units.AsNoTracking()
                .Where(u => stockItemIds.Contains(u.StockItemId) && u.Status == UnitStatus.Available)
                .GroupBy(u => u.StockItemId)
                .Select(g => new { StockItemId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.StockItemId, x => x.Count, cancellationToken);

        var displayedCounts = stockItems.ToDictionary(
            kvp => kvp.Key,
            kvp => StockItemRules.DisplayedAvailable(rawAvailableCounts.GetValueOrDefault(kvp.Key), kvp.Value.MaxDisplayedCount));

        var views = new List<AssemblyPublicView>(rows.Count);
        foreach (var assembly in rows)
        {
            if (assembly.StockMode != AssemblyStockMode.DisplayOnly)
            {
                views.Add(AssemblyMapping.ToPublicView(assembly));
                continue;
            }
            var copies = ComputeDisplayAvailableCopies(assembly, displayedCounts);
            if (hideUnavailableDisplayOnly && copies <= 0) continue;
            views.Add(AssemblyMapping.ToPublicView(assembly, stockItems, copies));
        }
        return views;
    }

    internal static int ComputeDisplayAvailableCopies(Assembly assembly, IReadOnlyDictionary<Guid, int> availableCounts)
    {
        if (assembly.PlannedParts.Count == 0 || assembly.PlannedParts.Any(p => p.StockItemId is null))
            return 0;
        var minCopies = AssemblyRules.MaxCopies;
        foreach (var group in assembly.PlannedParts.GroupBy(p => p.StockItemId!.Value))
        {
            var available = availableCounts.TryGetValue(group.Key, out var count) ? count : 0;
            var needed = group.Count();
            var possible = available / needed;
            if (possible < minCopies) minCopies = possible;
        }
        return minCopies;
    }

    /// <summary>Compensating rollback for a newly created draft build when purchase receipt fails downstream.</summary>
    public async Task RollbackDraftBuildAsync(Guid assemblyId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var assembly = await db.Assemblies.WithUnits().SingleOrDefaultAsync(a => a.Id == assemblyId, cancellationToken);
            if (assembly is null || assembly.Status != AssemblyStatus.Draft) return;
            foreach (var link in assembly.Units.ToList())
            {
                link.Unit.Status = UnitStatus.Available;
                link.Unit.AssemblyId = null;
                link.Unit.RowVersion++;
            }
            db.AssemblyUnits.RemoveRange(assembly.Units);
            db.Assemblies.Remove(assembly);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static RetailException BuildNotFound() => new(404, "The build was not found.");

    private static async Task<Assembly> LoadForPhotosAsync(RetailDbContext db, Guid id, CancellationToken cancellationToken)
    {
        var assembly = await db.Assemblies.SingleOrDefaultAsync(a => a.Id == id, cancellationToken)
            ?? throw new RetailException(404, "Assembly was not found.");
        AssemblyRules.EnsureEditable(assembly);
        return assembly;
    }
}
