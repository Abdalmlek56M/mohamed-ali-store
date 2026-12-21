using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace HardwareStore.Modules.Purchasing;

/// <summary>Sellers we buy from: search (phone first), create, edit, and optional DEC-15 person linking. One seller per phone number.</summary>
public sealed class SellerService(IDbContextFactory<PurchasingDbContext> contextFactory, TimeProvider timeProvider)
{
    private const int MaxResults = 50;
    private static readonly IReadOnlyList<string> EmptyRedacted = [];
    private static readonly IReadOnlyList<string> SellerProfileCostRedacted =
        ["totalPurchased", "totalPaid", "totalOwed", "availableCredit", "usedCredit"];
    private static readonly IReadOnlyList<string> SellerCostRedacted = ["totalPurchased", "totalPaid", "totalOwed"];
    private static readonly IReadOnlyList<string> SummaryTotalsRedacted = ["owedSellers", "totalOwed"];
    private static readonly IReadOnlyList<string> PurchaseListCostRedacted = ["total", "remaining", "receivedTotal"];

    /// <summary>An exact <paramref name="phone"/> (any common spelling) or a text <paramref name="search"/> on name and phone.</summary>
    public async Task<IReadOnlyList<SellerView>> ListAsync(string? phone, string? search, bool includeNationalId,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var sellers = db.Sellers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(phone))
        {
            var normalized = PurchaseRules.NormalizePhone(phone);
            sellers = sellers.Where(seller => seller.Phone == normalized);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var namePattern = LikePattern.Contains(search);
            var digits = string.Concat(search.Where(char.IsAsciiDigit));
            sellers = sellers.Where(seller => EF.Functions.ILike(seller.Name, namePattern, LikePattern.Escape)
                || (digits.Length >= 3 && seller.Phone.Contains(digits)));
        }
        var rows = await sellers.OrderBy(seller => seller.Name).ThenBy(seller => seller.Id).Take(MaxResults).ToListAsync(cancellationToken);
        return rows.Select(seller => ToView(seller, includeNationalId)).ToList();
    }

    public async Task<SellerView> GetAsync(Guid id, bool includeNationalId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var seller = await db.Sellers.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw NotFound();
        return ToView(seller, includeNationalId);
    }

    public async Task<PagedResult<SellerSaleContact>> SearchLinkedSaleContactsAsync(string? digits, string? namePattern,
        PageRequest paging, CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var linked = db.Sellers.AsNoTracking().Where(seller => seller.PersonId != null);
        var matching = digits is not null
            ? linked.Where(seller => seller.Phone.Contains(digits))
            : linked.Where(seller => EF.Functions.ILike(seller.Name, namePattern!, LikePattern.Escape));
        var total = await matching.CountAsync(cancellationToken);
        var items = await matching.OrderBy(seller => seller.Name).ThenBy(seller => seller.Id)
            .Skip(paging.Skip).Take(paging.PageSize)
            .Select(seller => new SellerSaleContact(seller.Id, seller.Name, seller.Phone, seller.RowVersion))
            .ToListAsync(cancellationToken);
        return new PagedResult<SellerSaleContact>(items, paging.Page, paging.PageSize, total);
    }

    /// <summary>Loads a single seller for targeted DEC-15 candidate review without scanning all sellers.</summary>
    public async Task<SellerLinkScanRow?> GetForLinkScanAsync(Guid sellerId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Sellers.AsNoTracking()
            .Where(s => s.Id == sellerId)
            .Select(s => new SellerLinkScanRow(s.Id, s.Kind, s.Name, s.Phone, s.PersonId, s.PersonLinkedAtUtc, s.RowVersion))
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>All sellers for DEC-15 read-only candidate scanning (never mutates records).</summary>
    public async Task<IReadOnlyList<SellerLinkScanRow>> ListAllForLinkScanAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.Sellers.AsNoTracking()
            .OrderBy(s => s.Name).ThenBy(s => s.Id)
            .Select(s => new SellerLinkScanRow(s.Id, s.Kind, s.Name, s.Phone, s.PersonId, s.PersonLinkedAtUtc, s.RowVersion))
            .ToListAsync(cancellationToken);
    }

    /// <summary>Explicitly links a seller to an Identity person id (idempotent when already linked to the same person).</summary>
    public async Task<(SellerView View, bool LinkedNow)> LinkPersonAsync(Guid sellerId, Guid personId, Guid actorId,
        long? expectedRowVersion = null, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sellers WHERE id = {sellerId} FOR UPDATE", cancellationToken);
            var seller = await db.Sellers.SingleOrDefaultAsync(row => row.Id == sellerId, cancellationToken) ?? throw NotFound();
            if (expectedRowVersion is long version && seller.RowVersion != version)
                throw new PurchasingException(409, "The seller was changed by another user.");
            if (seller.PersonId == personId)
            {
                await transaction.CommitAsync(cancellationToken);
                return (ToView(seller, includeNationalId: true), false);
            }
            if (seller.PersonId is Guid otherPersonId && otherPersonId != personId)
                throw new PurchasingException(409, "This seller is already linked to another person. Unlink first.");
            if (await db.Sellers.AsNoTracking().AnyAsync(row => row.Id != sellerId && row.PersonId == personId, cancellationToken))
                throw new PurchasingException(409, "This person is already linked to another seller.");

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            seller.PersonId = personId;
            seller.PersonLinkedAtUtc = now;
            seller.PersonLinkedByUserAccountId = actorId;
            seller.UpdatedAtUtc = now;
            seller.RowVersion++;
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new PurchasingException(409, "The seller was changed by another user.");
            }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                throw new PurchasingException(409, "This person is already linked to another seller.");
            }
            await transaction.CommitAsync(cancellationToken);
            return (ToView(seller, includeNationalId: true), true);
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
    }

    /// <summary>Reversibly unlinks a seller from its Person without erasing historical purchases or audit entries.</summary>
    public async Task<SellerView> UnlinkPersonAsync(Guid sellerId, long rowVersion, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var seller = await db.Sellers.SingleOrDefaultAsync(row => row.Id == sellerId, cancellationToken) ?? throw NotFound();
        if (seller.RowVersion != rowVersion)
            throw new PurchasingException(409, "The seller was changed by another user.");
        if (seller.PersonId is null)
            return ToView(seller, includeNationalId: true);
        seller.PersonId = null;
        seller.PersonLinkedAtUtc = null;
        seller.PersonLinkedByUserAccountId = null;
        seller.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        seller.RowVersion++;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new PurchasingException(409, "The seller was changed by another user.");
        }
        return ToView(seller, includeNationalId: true);
    }

    /// <summary>Paginated supplier directory with per-seller received-purchase totals and global owed KPIs (redacted to null without Inventory.ViewCosts).</summary>
    public async Task<SellerSummaryPage> ListSummaryAsync(SellerQuery query, CancellationToken cancellationToken = default,
        bool includeCosts = true)
    {
        if (query.OwedOnly && !includeCosts)
            throw PurchaseService.CostPermissionRequired("purchasing.filter_owed");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);

        var totalSellers = await db.Sellers.AsNoTracking().CountAsync(cancellationToken);
        SellerSummaryTotals summary;
        if (includeCosts)
        {
            var owedStats = await db.Purchases.AsNoTracking()
                .Where(p => (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived) && p.Remaining > 0)
                .GroupBy(p => p.SellerId)
                .Select(g => new { Owed = g.Sum(p => p.Remaining) })
                .ToListAsync(cancellationToken);
            summary = new SellerSummaryTotals(totalSellers, owedStats.Count, owedStats.Sum(x => x.Owed), EmptyRedacted);
        }
        else
        {
            summary = new SellerSummaryTotals(totalSellers, null, null, SummaryTotalsRedacted);
        }

        var sellers = db.Sellers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Kind))
        {
            var kind = PurchaseRules.ParseSellerKind(query.Kind);
            sellers = sellers.Where(s => s.Kind == kind);
        }
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var namePattern = LikePattern.Contains(query.Search);
            var digits = string.Concat(query.Search.Where(char.IsAsciiDigit));
            sellers = sellers.Where(s => EF.Functions.ILike(s.Name, namePattern, LikePattern.Escape)
                || (digits.Length >= 3 && s.Phone.Contains(digits)));
        }

        if (!includeCosts)
        {
            var totalNoCost = await sellers.CountAsync(cancellationToken);
            var pageNoCost = await sellers
                .OrderBy(s => s.Name).ThenBy(s => s.Id)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(s => new
                {
                    s.Id,
                    s.Kind,
                    s.Name,
                    s.Phone,
                    s.Governorate,
                    s.Area,
                    s.CreatedAtUtc,
                    PurchaseCount = db.Purchases.Count(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)),
                    LastPurchaseDate = db.Purchases.Where(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)).Max(p => (DateOnly?)p.PurchaseDate)
                })
                .ToListAsync(cancellationToken);
            var noCostItems = pageNoCost.Select(x => new SellerListItem(x.Id, x.Kind, x.Name, x.Phone, x.Governorate, x.Area,
                x.PurchaseCount, null, null, null, x.LastPurchaseDate, x.CreatedAtUtc, SellerCostRedacted)).ToList();
            return new SellerSummaryPage(noCostItems, page, pageSize, totalNoCost, summary);
        }

        var projected = sellers.Select(s => new
        {
            s.Id,
            s.Kind,
            s.Name,
            s.Phone,
            s.Governorate,
            s.Area,
            s.CreatedAtUtc,
            PurchaseCount = db.Purchases.Count(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)),
            TotalPurchased = db.Purchases.Where(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)).Sum(p => (decimal?)p.ReceivedTotal) ?? 0m,
            TotalPaid = db.Purchases.Where(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)).Sum(p => (decimal?)(p.PaidAmount + p.TradeInValue)) ?? 0m,
            TotalOwed = db.Purchases.Where(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)).Sum(p => (decimal?)p.Remaining) ?? 0m,
            LastPurchaseDate = db.Purchases.Where(p => p.SellerId == s.Id && (p.Status == PurchaseStatus.Received || p.Status == PurchaseStatus.PartiallyReceived)).Max(p => (DateOnly?)p.PurchaseDate)
        });

        if (query.OwedOnly) projected = projected.Where(x => x.TotalOwed > 0);

        var total = await projected.CountAsync(cancellationToken);
        var rows = await projected
            .OrderByDescending(x => x.TotalOwed).ThenByDescending(x => x.TotalPurchased).ThenBy(x => x.Name)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var items = rows.Select(x => new SellerListItem(x.Id, x.Kind, x.Name, x.Phone, x.Governorate, x.Area,
            x.PurchaseCount, x.TotalPurchased, x.TotalPaid, x.TotalOwed,
            x.LastPurchaseDate, x.CreatedAtUtc, EmptyRedacted)).ToList();

        return new SellerSummaryPage(items, page, pageSize, total, summary);
    }

    /// <summary>Full supplier profile: contact details, received-purchase financial totals, and purchase history (newest first).</summary>
    public async Task<SellerProfileView> GetProfileAsync(Guid id, bool includeNationalId, CancellationToken cancellationToken = default,
        bool includeCosts = true)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var seller = await db.Sellers.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw NotFound();
        var sellerSummary = new SellerSummary(seller.Id, seller.Kind, seller.Name, seller.Phone);

        var purchases = await db.Purchases.AsNoTracking()
            .Where(p => p.SellerId == id)
            .OrderByDescending(p => p.PurchaseDate)
            .ThenByDescending(p => p.CreatedAtUtc)
            .Select(p => new
            {
                p.Id,
                p.Code,
                p.Kind,
                p.Status,
                p.PurchaseDate,
                p.Total,
                p.ReceivedTotal,
                p.PaidAmount,
                p.TradeInValue,
                p.Remaining,
                LineCount = p.Lines.Count,
                p.CreatedAtUtc,
                p.IsBillPosted
            })
            .ToListAsync(cancellationToken);

        var received = purchases.Where(p => PurchaseStatus.IsReceivedOrPartial(p.Status)).ToList();
        decimal? totalPurchased = includeCosts ? received.Sum(p => p.ReceivedTotal) : null;
        decimal? totalPaid = includeCosts ? received.Sum(p => p.PaidAmount + p.TradeInValue) : null;
        decimal? totalOwed = includeCosts ? received.Sum(p => p.Remaining) : null;
        DateOnly? lastDate = received.Count > 0 ? received.Max(p => p.PurchaseDate) : null;

        var list = purchases.Select(p => new PurchaseListItem(p.Id, p.Code, sellerSummary, p.Kind, p.Status, p.PurchaseDate,
            includeCosts ? p.Total : null,
            includeCosts ? p.Remaining : null,
            p.LineCount, p.CreatedAtUtc, p.IsBillPosted,
            includeCosts ? EmptyRedacted : PurchaseListCostRedacted,
            includeCosts ? p.ReceivedTotal : null)).ToList();

        decimal? availableCredit = null;
        decimal? usedCredit = null;
        if (includeCosts)
        {
            var creditSummary = await db.SupplierCreditEntries.AsNoTracking()
                .Where(c => c.SellerId == id)
                .GroupBy(c => c.EntryType)
                .Select(g => new { EntryType = g.Key, Sum = g.Sum(c => (decimal?)c.Amount) ?? 0m })
                .ToListAsync(cancellationToken);
            availableCredit = decimal.Round(creditSummary.Sum(c => c.Sum), 2);
            usedCredit = decimal.Round(creditSummary.Where(c => c.EntryType == SupplierCreditEntryType.Applied).Sum(c => -c.Sum), 2);
        }

        return new SellerProfileView(ToView(seller, includeNationalId), received.Count, totalPurchased, totalPaid, totalOwed,
            lastDate, list, ReturnTotals: null, RedactedFields: includeCosts ? EmptyRedacted : SellerProfileCostRedacted,
            AvailableCredit: availableCredit, UsedCredit: usedCredit);
    }

    public async Task<SellerView> CreateAsync(SellerRequest request, CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var seller = new Seller { Id = Guid.CreateVersion7(), Kind = string.Empty, Name = string.Empty, Phone = string.Empty, CreatedAtUtc = now };
        SellerRules.Apply(seller, request);
        seller.UpdatedAtUtc = now;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await EnsurePhoneIsFreeAsync(db, seller.Phone, seller.Id, cancellationToken);
        db.Sellers.Add(seller);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            await EnsurePhoneIsFreeAsync(db, seller.Phone, seller.Id, cancellationToken);
            throw new PurchasingException(409, "This phone number already belongs to another seller.");
        }
        return ToView(seller, true);
    }

    public async Task<SellerView> UpdateAsync(Guid id, SellerRequest request, CancellationToken cancellationToken = default)
    {
        var rowVersion = request.RowVersion ?? throw new PurchasingException(400, "The seller version is required.");
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var seller = await db.Sellers.SingleOrDefaultAsync(row => row.Id == id, cancellationToken) ?? throw NotFound();
        if (seller.RowVersion != rowVersion) throw new PurchasingException(409, "The seller was changed by another user.");
        SellerRules.Apply(seller, request);
        await EnsurePhoneIsFreeAsync(db, seller.Phone, seller.Id, cancellationToken);
        seller.UpdatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime();
        seller.RowVersion++;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new PurchasingException(409, "The seller was changed by another user.");
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            await EnsurePhoneIsFreeAsync(db, seller.Phone, seller.Id, cancellationToken);
            throw new PurchasingException(409, "This phone number already belongs to another seller.");
        }
        return ToView(seller, true);
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    private static async Task EnsurePhoneIsFreeAsync(PurchasingDbContext db, string phone, Guid sellerId, CancellationToken cancellationToken)
    {
        var existing = await db.Sellers.AsNoTracking().Where(row => row.Phone == phone && row.Id != sellerId)
            .Select(row => new { row.Id, row.Name }).FirstOrDefaultAsync(cancellationToken);
        if (existing is not null)
            throw new PurchasingException(409, $"This phone number already belongs to the seller {existing.Name} ({existing.Id}).");
    }

    private static PurchasingException NotFound() => new(404, "Seller was not found.");

    private static SellerView ToView(Seller seller, bool includeNationalId) => new(seller.Id, seller.Kind, seller.Name, seller.Phone,
        includeNationalId ? seller.NationalId : null, seller.Governorate, seller.Area, seller.Source, seller.Notes,
        seller.CreatedAtUtc, seller.UpdatedAtUtc, seller.RowVersion,
        seller.PersonId, seller.PersonLinkedAtUtc, seller.PersonLinkedByUserAccountId);
}
