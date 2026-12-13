using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Purchasing;

/// <summary>Sellers we buy from: search (phone first), create and edit. One seller per phone number.</summary>
public sealed class SellerService(IDbContextFactory<PurchasingDbContext> contextFactory, TimeProvider timeProvider)
{
    private const int MaxResults = 50;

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

    /// <summary>Paginated supplier directory with per-seller received-purchase totals and global owed KPIs.</summary>
    public async Task<SellerSummaryPage> ListSummaryAsync(SellerQuery query, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize);

        var totalSellers = await db.Sellers.AsNoTracking().CountAsync(cancellationToken);
        var owedStats = await db.Purchases.AsNoTracking()
            .Where(p => p.Status == PurchaseStatus.Received && p.Remaining > 0)
            .GroupBy(p => p.SellerId)
            .Select(g => new { Owed = g.Sum(p => p.Remaining) })
            .ToListAsync(cancellationToken);
        var summary = new SellerSummaryTotals(totalSellers, owedStats.Count, owedStats.Sum(x => x.Owed));

        var sellers = db.Sellers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Kind))
        {
            var kind = query.Kind.Trim();
            sellers = sellers.Where(s => s.Kind == kind);
        }
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var namePattern = LikePattern.Contains(query.Search);
            var digits = string.Concat(query.Search.Where(char.IsAsciiDigit));
            sellers = sellers.Where(s => EF.Functions.ILike(s.Name, namePattern, LikePattern.Escape)
                || (digits.Length >= 3 && s.Phone.Contains(digits)));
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
            PurchaseCount = db.Purchases.Count(p => p.SellerId == s.Id && p.Status == PurchaseStatus.Received),
            TotalPurchased = db.Purchases.Where(p => p.SellerId == s.Id && p.Status == PurchaseStatus.Received).Sum(p => (decimal?)p.Total) ?? 0m,
            TotalPaid = db.Purchases.Where(p => p.SellerId == s.Id && p.Status == PurchaseStatus.Received).Sum(p => (decimal?)(p.PaidAmount + p.TradeInValue)) ?? 0m,
            TotalOwed = db.Purchases.Where(p => p.SellerId == s.Id && p.Status == PurchaseStatus.Received).Sum(p => (decimal?)p.Remaining) ?? 0m,
            LastPurchaseDate = db.Purchases.Where(p => p.SellerId == s.Id && p.Status == PurchaseStatus.Received).Max(p => (DateOnly?)p.PurchaseDate)
        });

        if (query.OwedOnly) projected = projected.Where(x => x.TotalOwed > 0);

        var total = await projected.CountAsync(cancellationToken);
        var rows = await projected
            .OrderByDescending(x => x.TotalOwed)
            .ThenByDescending(x => x.TotalPurchased)
            .ThenBy(x => x.Name)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var items = rows.Select(x => new SellerListItem(x.Id, x.Kind, x.Name, x.Phone, x.Governorate, x.Area,
            x.PurchaseCount, x.TotalPurchased, x.TotalPaid, x.TotalOwed, x.LastPurchaseDate, x.CreatedAtUtc)).ToList();

        return new SellerSummaryPage(items, page, pageSize, total, summary);
    }

    /// <summary>Full supplier profile: contact details, received-purchase financial totals, and purchase history (newest first).</summary>
    public async Task<SellerProfileView> GetProfileAsync(Guid id, bool includeNationalId, CancellationToken cancellationToken = default)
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
                p.PaidAmount,
                p.TradeInValue,
                p.Remaining,
                LineCount = p.Lines.Count,
                p.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        var received = purchases.Where(p => p.Status == PurchaseStatus.Received).ToList();
        var totalPurchased = received.Sum(p => p.Total);
        var totalPaid = received.Sum(p => p.PaidAmount + p.TradeInValue);
        var totalOwed = received.Sum(p => p.Remaining);
        DateOnly? lastDate = received.Count > 0 ? received.Max(p => p.PurchaseDate) : null;

        var list = purchases.Select(p => new PurchaseListItem(p.Id, p.Code, sellerSummary, p.Kind, p.Status, p.PurchaseDate,
            p.Total, p.Remaining, p.LineCount, p.CreatedAtUtc)).ToList();

        return new SellerProfileView(ToView(seller, includeNationalId), received.Count, totalPurchased, totalPaid, totalOwed, lastDate, list);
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
        await db.SaveChangesAsync(cancellationToken);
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
        await db.SaveChangesAsync(cancellationToken);
        return ToView(seller, true);
    }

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
        seller.CreatedAtUtc, seller.UpdatedAtUtc, seller.RowVersion);
}
