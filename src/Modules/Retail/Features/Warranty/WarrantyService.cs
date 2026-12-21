using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Warranty registry: the public lookup (item code or serial only), a customer's own warranties and the
/// admin list with manual voiding (sticker removed or damaged).
/// </summary>
public sealed class WarrantyService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider, IWarrantyPolicy policy)
{
    private const int PageSize = 50;
    private const int LookupLimit = 100;
    private const string PublicLookupHint = "Search by the item code on the Mohamed Ali sticker or the serial number. Your full warranty list is in your account.";

    /// <summary>The public warranty pages do not exist while the shop gives no warranty.</summary>
    public async Task EnsureEnabledAsync(CancellationToken cancellationToken = default)
    {
        if (!await policy.IsEnabledAsync(cancellationToken)) throw new RetailException(404, "Warranty was not found.");
    }

    public async Task<WarrantyLookupResult> LookupAsync(string? query, CancellationToken cancellationToken = default)
    {
        await EnsureEnabledAsync(cancellationToken);
        var (kind, value) = WarrantyRules.ParseLookup(query);
        if (!WarrantyRules.IsPublicLookup(kind)) throw new RetailException(400, PublicLookupHint);
        var now = timeProvider.GetUtcNow();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await Matching(db, kind, value).OrderByDescending(w => w.StartsAtUtc).ThenBy(w => w.Code).Take(LookupLimit).ToListAsync(cancellationToken);
        return new WarrantyLookupResult(rows.Select(w => PublicView(w, now)).ToList());
    }

    /// <summary>The customer's own warranties (empty while the shop gives no warranty).</summary>
    public async Task<IReadOnlyList<WarrantyAccountView>> ListMineAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        if (!await policy.IsEnabledAsync(cancellationToken)) return [];
        var now = timeProvider.GetUtcNow();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Warranties.AsNoTracking().Where(w => w.UserAccountId == userId).OrderByDescending(w => w.StartsAtUtc).ThenBy(w => w.Code)
            .Join(db.Orders, w => w.OrderId, o => o.Id, (w, o) => new { Warranty = w, o.Reference }).ToListAsync(cancellationToken);
        var numbers = await InvoiceNumbersAsync(db, rows.Select(row => row.Warranty.OrderId), cancellationToken);
        return rows.Select(row =>
        {
            var view = PublicView(row.Warranty, now);
            return new WarrantyAccountView(row.Warranty.OrderId, row.Reference, numbers.GetValueOrDefault(row.Warranty.OrderId), view.Code, view.Name, view.Condition, view.BuildCode, view.Label,
                view.StartsAtUtc, view.EndsAtUtc, view.Status, view.DaysLeft);
        }).ToList();
    }

    public async Task<PagedResult<WarrantyAdminView>> ListAdminAsync(string? query, string? status, int page, bool includeContact, bool includeSerial,
        CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow();
        var paging = PageRequest.Of(page, PageSize);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var warranties = db.Warranties.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var (kind, value) = WarrantyRules.ParseLookup(query);
            warranties = Matching(db, kind, value);
        }
        warranties = FilterStatus(warranties, status, now);
        var total = await warranties.CountAsync(cancellationToken);
        var rows = await warranties.OrderByDescending(w => w.StartsAtUtc).ThenBy(w => w.Code).Skip(paging.Skip).Take(paging.PageSize)
            .Join(db.Orders, w => w.OrderId, o => o.Id, (w, o) => new { Warranty = w, o.Reference, o.CustomerName }).ToListAsync(cancellationToken);
        var items = await AdminViewsAsync(db, rows.Select(row => (row.Warranty, row.Reference, row.CustomerName)).ToList(), now, includeContact, includeSerial, cancellationToken);
        return new PagedResult<WarrantyAdminView>(items, paging.Page, paging.PageSize, total);
    }

    /// <summary>The warranties of one customer account (see <see cref="CustomerOwnership"/>), newest first, for the customer 360 view.</summary>
    public async Task<IReadOnlyList<WarrantyAdminView>> ListForCustomerAsync(Guid accountId, string? phoneKey, bool includeSerial,
        CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Warranties.AsNoTracking().Where(CustomerOwnership.WarrantiesOf(accountId, phoneKey))
            .OrderByDescending(w => w.StartsAtUtc).ThenBy(w => w.Code)
            .Join(db.Orders, w => w.OrderId, o => o.Id, (w, o) => new { Warranty = w, Order = o })
            .Where(row => row.Warranty.UserAccountId == accountId || row.Order.PosSupplierPersonId == null)
            .Select(row => new { row.Warranty, row.Order.Reference, row.Order.CustomerName })
            .ToListAsync(cancellationToken);
        return await AdminViewsAsync(db, rows.Select(row => (row.Warranty, row.Reference, row.CustomerName)).ToList(), now, false, includeSerial, cancellationToken);
    }

    /// <summary>Voids one warranty by hand (for example the Mohamed Ali sticker was removed or damaged).</summary>
    public async Task<WarrantyAdminView> VoidAsync(Guid id, WarrantyVoidRequest request, Guid actorId, bool includeContact = false, bool includeSerial = false, CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var warranty = await db.Warranties.SingleOrDefaultAsync(w => w.Id == id, cancellationToken) ?? throw new RetailException(404, "Warranty was not found.");
        if (warranty.RowVersion != request.RowVersion) throw new RetailException(409, "The warranty was changed by another user.");
        WarrantyRules.Void(warranty, request.Reason, actorId, now);
        await db.SaveChangesAsync(cancellationToken);
        return await FullAdminViewAsync(db, warranty, now, includeContact, includeSerial, cancellationToken);
    }

    /// <summary>Adds months to a warranty that has an end date and records why (append-only history).</summary>
    public async Task<WarrantyAdminView> ExtendAsync(Guid id, WarrantyExtendRequest request, Guid actorId, bool includeContact = false, bool includeSerial = false, CancellationToken cancellationToken = default)
    {
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM warranties WHERE id = {id} FOR UPDATE", cancellationToken);
            var warranty = await db.Warranties.SingleOrDefaultAsync(w => w.Id == id, cancellationToken) ?? throw new RetailException(404, "Warranty was not found.");
            if (request.RowVersion is long rowVersion && warranty.RowVersion != rowVersion)
                throw new RetailException(409, "The warranty was changed by another user.");
            db.WarrantyExtensions.Add(WarrantyRules.Extend(warranty, request.Months, request.Reason, actorId, now));
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new RetailException(409, "The warranty was changed by another user.");
            }
            await transaction.CommitAsync(cancellationToken);
            return await FullAdminViewAsync(db, warranty, now, includeContact, includeSerial, cancellationToken);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static async Task<WarrantyAdminView> FullAdminViewAsync(RetailDbContext db, Warranty warranty, DateTimeOffset now, bool includeContact, bool includeSerial, CancellationToken cancellationToken)
    {
        var order = await db.Orders.AsNoTracking().Where(o => o.Id == warranty.OrderId).Select(o => new { o.Reference, o.CustomerName }).SingleAsync(cancellationToken);
        return (await AdminViewsAsync(db, [(warranty, order.Reference, order.CustomerName)], now, includeContact, includeSerial, cancellationToken)).Single();
    }

    private static async Task<IReadOnlyList<WarrantyAdminView>> AdminViewsAsync(RetailDbContext db,
        IReadOnlyList<(Warranty Warranty, string Reference, string CustomerName)> rows, DateTimeOffset now, bool includeContact, bool includeSerial,
        CancellationToken cancellationToken)
    {
        var numbers = await InvoiceNumbersAsync(db, rows.Select(row => row.Warranty.OrderId), cancellationToken);
        var ids = rows.Select(row => row.Warranty.Id).ToList();
        var extended = await db.WarrantyExtensions.AsNoTracking().Where(extension => ids.Contains(extension.WarrantyId))
            .GroupBy(extension => extension.WarrantyId).Select(group => new { group.Key, Months = group.Sum(extension => extension.Months) })
            .ToDictionaryAsync(group => group.Key, group => group.Months, cancellationToken);
        return rows.Select(row => AdminView(row.Warranty, row.Reference, numbers.GetValueOrDefault(row.Warranty.OrderId), row.CustomerName, now,
            includeContact, includeSerial, extended.GetValueOrDefault(row.Warranty.Id))).ToList();
    }

    private static IQueryable<Warranty> Matching(RetailDbContext db, WarrantyLookupKind kind, string value)
    {
        var warranties = db.Warranties.AsNoTracking();
        return kind switch
        {
            WarrantyLookupKind.Code => warranties.Where(w => w.Code == value),
            WarrantyLookupKind.OrderReference => warranties.Where(w => db.Orders.Any(o => o.Id == w.OrderId && o.Reference == value)),
            WarrantyLookupKind.InvoiceNumber => warranties.Where(w => db.Invoices.Any(i => i.OrderId == w.OrderId && i.Number == value)),
            WarrantyLookupKind.Phone => warranties.Where(w => w.PhoneNumber == value),
            _ => warranties.Where(w => w.SerialNumber != null && w.SerialNumber.ToUpper() == value.ToUpper())
        };
    }

    private static async Task<Dictionary<Guid, string>> InvoiceNumbersAsync(RetailDbContext db, IEnumerable<Guid> orderIds, CancellationToken cancellationToken)
    {
        var ids = orderIds.Distinct().ToList();
        return await db.Invoices.AsNoTracking().Where(invoice => ids.Contains(invoice.OrderId)).ToDictionaryAsync(invoice => invoice.OrderId, invoice => invoice.Number, cancellationToken);
    }

    private static IQueryable<Warranty> FilterStatus(IQueryable<Warranty> warranties, string? status, DateTimeOffset now) => status?.Trim() switch
    {
        null or "" => warranties,
        WarrantyStatus.Active => warranties.Where(w => w.VoidedAtUtc == null && (w.EndsAtUtc == null || w.EndsAtUtc > now)),
        WarrantyStatus.Expired => warranties.Where(w => w.VoidedAtUtc == null && w.EndsAtUtc != null && w.EndsAtUtc <= now),
        WarrantyStatus.Void => warranties.Where(w => w.VoidedAtUtc != null),
        _ => throw new RetailException(400, "Status must be Active, Expired or Void.")
    };

    private static WarrantyPublicView PublicView(Warranty w, DateTimeOffset now) => new(w.Code, w.Name, w.Condition, w.BuildCode, w.Label,
        w.StartsAtUtc, w.EndsAtUtc, WarrantyRules.Status(w, now), WarrantyRules.DaysLeft(w, now));

    private static WarrantyAdminView AdminView(Warranty w, string orderReference, string? invoiceNumber, string customerName, DateTimeOffset now, bool includeContact, bool includeSerial, int extendedMonths) =>
        new(w.Id, w.OrderId, orderReference, invoiceNumber, w.Code, w.Name, w.Condition, w.BuildCode, w.Label, w.StartsAtUtc, w.EndsAtUtc,
            WarrantyRules.Status(w, now), WarrantyRules.DaysLeft(w, now), includeContact ? customerName : null, includeContact ? w.PhoneNumber : null,
            includeSerial ? w.SerialNumber : null, w.VoidedAtUtc, w.VoidReason, w.RowVersion, extendedMonths);
}
