using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;

/// <summary>The admin dashboard: the Retail money dashboard plus the category names (Catalog), the new customer requests and the top notify-me demand (Storefront).</summary>
public sealed record AdminDashboardView(DashboardView Dashboard, int NewRequests, IReadOnlyList<NotifyMeDemandRow> NotifyMeDemand);

public sealed class DashboardComposer(DashboardService dashboard, TaxonomyService taxonomy, IDbContextFactory<StorefrontDbContext> storefrontFactory,
    NotifyMeService notifyMe)
{
    private const int TopDemand = 5;

    public async Task<AdminDashboardView> BuildAsync(DateOnly from, DateOnly to, TimeZoneInfo zone, CancellationToken cancellationToken,
        bool includeVaults = true, bool includeCosts = true, bool includeRequests = true)
    {
        var view = await dashboard.BuildAsync(from, to, zone, cancellationToken);
        var names = await InvoiceDocuments.CategoryNamesAsync(taxonomy, cancellationToken);
        var named = view with
        {
            Current = includeCosts ? view.Current : view.Current with { NetProfit = null },
            Previous = includeCosts ? view.Previous : view.Previous with { NetProfit = null },
            Changes = includeCosts ? view.Changes : view.Changes with { NetProfit = null },
            Days = includeCosts ? view.Days : view.Days.Select(day => day with { NetItemProfit = null }).ToList(),
            Snapshot = view.Snapshot with
            {
                StockValueAtCost = includeCosts ? view.Snapshot.StockValueAtCost : null,
                PartnerDues = includeCosts ? view.Snapshot.PartnerDues : null,
                CashAvailable = includeVaults ? view.Snapshot.CashAvailable : null,
                Accounts = includeVaults ? view.Snapshot.Accounts : []
            },
            TopCategories = view.TopCategories
                .Select(row => row with
                {
                    CategoryName = row.CategoryId is Guid id && names.TryGetValue(id, out var name) ? name : null,
                    Cost = includeCosts ? row.Cost : null,
                    Margin = includeCosts ? row.Margin : null,
                    MarginPercent = includeCosts ? row.MarginPercent : null
                }).ToList(),
            NewVsUsed = includeCosts
                ? view.NewVsUsed
                : view.NewVsUsed.Select(row => row with { Cost = null, Margin = null, MarginPercent = null }).ToList(),
            StockAging = includeCosts
                ? view.StockAging
                : view.StockAging with
                {
                    CostTotal = null,
                    Oldest = view.StockAging.Oldest.Select(u => u with { Cost = null }).ToList()
                },
            PartnerProfitsThisMonth = includeCosts ? view.PartnerProfitsThisMonth : null
        };
        if (!includeRequests)
            return new AdminDashboardView(named, 0, []);
        await using var storefront = await storefrontFactory.CreateDbContextAsync(cancellationToken);
        var newRequests = await storefront.CustomerRequests.AsNoTracking().CountAsync(item => item.Status == CustomerRequestStatus.New, cancellationToken);
        var demand = (await notifyMe.DemandAsync(from, to, cancellationToken)).Take(TopDemand).ToList();
        return new AdminDashboardView(named, newRequests, demand);
    }
}
