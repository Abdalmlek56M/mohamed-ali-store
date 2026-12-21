using HardwareStore.Modules.Identity;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>
/// Merges a duplicate customer account into the one to keep (decision 11: it crosses four modules, so Host orchestrates).
/// Identity owns both account locks and the shared transaction. No module commits a partial move.
/// </summary>
public sealed class CustomerMergeOrchestrator(
    CustomerMergeService identity,
    CustomerSalesService sales,
    AccountRequestService requests,
    SavedBuildStore savedBuilds,
    BuildReactionStore buildReactions,
    FavouriteService favourites,
    CustomerNotificationService notifications,
    CustomerProfileComposer composer)
{
    public async Task<CustomerProfile> MergeAsync(Guid targetId, Guid sourceId, Guid actorId, bool includeSerial, CancellationToken cancellationToken)
    {
        await identity.MergeAsync(targetId, sourceId, actorId, async (transaction, ct) =>
        {
            var moved = await sales.MoveAsync(sourceId, targetId, transaction, ct);
            var movedRequests = await requests.MoveAsync(sourceId, targetId, transaction, ct);
            var movedBuilds = await savedBuilds.MoveOwnerAsync(sourceId, targetId, transaction, ct);
            await buildReactions.MoveAsync(sourceId, targetId, transaction, ct);
            await favourites.MoveAsync(sourceId, targetId, transaction, ct);
            await notifications.MoveAsync(sourceId, targetId, transaction, ct);
            return new CustomerMergeCounts(moved.Orders, moved.Warranties, movedRequests, movedBuilds);
        }, cancellationToken);
        return await composer.GetAsync(targetId, includeSerial, cancellationToken);
    }
}
