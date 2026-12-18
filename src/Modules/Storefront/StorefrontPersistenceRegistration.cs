using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HardwareStore.Modules.Storefront;

public static class StorefrontPersistenceRegistration
{
    public static IServiceCollection AddStorefrontModule(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");
        services.AddAuditedDbContextFactory<StorefrontDbContext>(connectionString);
        services.AddStorefrontAuditRestore();
        services.AddScoped<StoreSettingsService>();
        services.AddScoped<StorefrontCustomizerService>();
        services.AddScoped<FavouriteService>();
        services.AddScoped<CustomerNotificationService>();
        services.AddScoped<ContentArticleService>();
        services.AddScoped<ContentFaqService>();
        services.AddScoped<ITrashSource, ArticleTrashSource>();
        services.AddScoped<ITrashSource, FaqTrashSource>();
        services.AddScoped<IDataResetSource, StorefrontDataReset>();
        services.AddScoped<ContentPolicyService>();
        services.AddScoped<OfferService>();
        services.AddScoped<BannerService>();
        services.AddScoped<CustomerRequestService>();
        services.AddScoped<RequestPhotoService>();
        services.AddScoped<RequestFollowUpService>();
        services.AddScoped<NotifyMeService>();
        services.AddScoped<AccountRequestService>();
        return services;
    }
}

public sealed class StorefrontDbContextFactory : IDesignTimeDbContextFactory<StorefrontDbContext>
{
    public StorefrontDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<StorefrontDbContext>()
            .UseNpgsql("Host=localhost;Database=storefront_design;Username=unused;Password=unused")
            .Options;
        return new StorefrontDbContext(options);
    }
}
