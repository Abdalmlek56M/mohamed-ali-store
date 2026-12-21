using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Purchasing;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

public static class SellerPersonMatchClassification
{
    public const string AlreadyLinked = "AlreadyLinked";
    public const string ExactPhoneSingleMatch = "ExactPhoneSingleMatch";
    public const string AmbiguousSharedPhone = "AmbiguousSharedPhone";
    public const string NameOnlyCandidate = "NameOnlyCandidate";
    public const string NoMatch = "NoMatch";
}

public sealed record SellerLinkPersonRequest(Guid? PersonId = null, bool CreateNewPerson = false, long? RowVersion = null);

public sealed record SellerPersonLinkCandidateItem(
    Guid SellerId,
    string SellerKind,
    string SellerName,
    string SellerPhone,
    Guid? LinkedPersonId,
    DateTimeOffset? PersonLinkedAtUtc,
    long SellerRowVersion,
    string Classification,
    IReadOnlyList<PersonLinkSnapshot> Candidates);

public sealed record SellerPersonLinkCandidatesReport(
    int TotalSellers,
    int LinkedCount,
    int UnlinkedCount,
    int ExactPhoneSingleMatchCount,
    int AmbiguousSharedPhoneCount,
    int NameOnlyCandidateCount,
    int NoMatchCount,
    IReadOnlyList<SellerPersonLinkCandidateItem> Items,
    int Page = 1,
    int PageSize = 0,
    int TotalItems = 0);

public sealed record SellerPersonLinkResult(SellerView Seller, PersonLinkSnapshot Person, bool LinkedNow);

/// <summary>
/// Coordinates DEC-15 optional Seller-to-Person linking across Purchasing and Identity.
/// Serializes per-seller link mutations via advisory lock and compensates orphan Persons on failure.
/// Never auto-merges or auto-links by name/phone, never creates logins or roles, and never nets/offsets customer and supplier balances.
/// </summary>
public sealed class SellerPersonLinkService(SellerService sellers, PersonSupplierLinkService people, PurchaseService purchases,
    ILogger<SellerPersonLinkService>? logger = null)
{
    private readonly ILogger<SellerPersonLinkService> _logger = logger ?? NullLogger<SellerPersonLinkService>.Instance;

    /// <summary>
    /// Read-only candidate review report for legacy/unlinked sellers; modifies nothing.
    /// Supports targeted single-seller lookup (<paramref name="sellerId"/>) without scanning all people, plus optional pagination.
    /// </summary>
    public async Task<SellerPersonLinkCandidatesReport> ReviewCandidatesAsync(bool includeLinked = false,
        CancellationToken cancellationToken = default, Guid? sellerId = null, int? page = null, int? pageSize = null)
    {
        if (sellerId is Guid singleSellerId)
        {
            var seller = await sellers.GetForLinkScanAsync(singleSellerId, cancellationToken)
                ?? throw new PurchasingException(404, "Seller was not found.");
            var matchedPeople = await people.FindCandidatesForSellerAsync(seller.Name, seller.Phone, seller.PersonId, cancellationToken);
            return BuildReport([seller], matchedPeople, includeLinked: includeLinked || seller.PersonId is not null, page: null, pageSize: null);
        }

        var allSellers = await sellers.ListAllForLinkScanAsync(cancellationToken);
        var allPeople = await people.ListPeopleForSupplierReviewAsync(cancellationToken);
        return BuildReport(allSellers, allPeople, includeLinked, page, pageSize);
    }

    private static SellerPersonLinkCandidatesReport BuildReport(IReadOnlyList<SellerLinkScanRow> allSellers,
        IReadOnlyList<PersonLinkSnapshot> allPeople, bool includeLinked, int? page, int? pageSize)
    {
        var byPhone = allPeople
            .Where(p => p.NormalizedPhone is not null)
            .GroupBy(p => p.NormalizedPhone!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<PersonLinkSnapshot>)g.OrderBy(p => p.PersonCode, StringComparer.Ordinal).ToList(), StringComparer.Ordinal);
        var byName = allPeople
            .GroupBy(p => p.FullName.Trim(), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<PersonLinkSnapshot>)g.OrderBy(p => p.PersonCode, StringComparer.Ordinal).ToList(), StringComparer.OrdinalIgnoreCase);
        var byId = allPeople.ToDictionary(p => p.PersonId);

        int linkedCount = 0, exactCount = 0, ambiguousCount = 0, nameOnlyCount = 0, noMatchCount = 0;
        var items = new List<SellerPersonLinkCandidateItem>();
        foreach (var seller in allSellers)
        {
            if (seller.PersonId is Guid linkedId)
            {
                linkedCount++;
                if (includeLinked)
                {
                    IReadOnlyList<PersonLinkSnapshot> current = byId.TryGetValue(linkedId, out var snap) ? [snap] : [];
                    items.Add(new SellerPersonLinkCandidateItem(seller.Id, seller.Kind, seller.Name, seller.Phone,
                        linkedId, seller.PersonLinkedAtUtc, seller.RowVersion, SellerPersonMatchClassification.AlreadyLinked, current));
                }
                continue;
            }

            string classification;
            IReadOnlyList<PersonLinkSnapshot> candidates;
            if (byPhone.TryGetValue(seller.Phone, out var phoneMatches) && phoneMatches.Count > 0)
            {
                candidates = phoneMatches;
                if (phoneMatches.Count == 1)
                {
                    classification = SellerPersonMatchClassification.ExactPhoneSingleMatch;
                    exactCount++;
                }
                else
                {
                    classification = SellerPersonMatchClassification.AmbiguousSharedPhone;
                    ambiguousCount++;
                }
            }
            else if (byName.TryGetValue(seller.Name.Trim(), out var nameMatches) && nameMatches.Count > 0)
            {
                candidates = nameMatches;
                classification = SellerPersonMatchClassification.NameOnlyCandidate;
                nameOnlyCount++;
            }
            else
            {
                candidates = [];
                classification = SellerPersonMatchClassification.NoMatch;
                noMatchCount++;
            }

            items.Add(new SellerPersonLinkCandidateItem(seller.Id, seller.Kind, seller.Name, seller.Phone,
                null, null, seller.RowVersion, classification, candidates));
        }

        var totalItems = items.Count;
        if (page is not null || pageSize is not null)
        {
            var (normalizedPage, normalizedPageSize) = PageRequest.Of(page ?? 1, pageSize ?? PageRequest.DefaultPageSize);
            var paged = items.Skip((normalizedPage - 1) * normalizedPageSize).Take(normalizedPageSize).ToList();
            return new SellerPersonLinkCandidatesReport(
                allSellers.Count, linkedCount, allSellers.Count - linkedCount,
                exactCount, ambiguousCount, nameOnlyCount, noMatchCount, paged,
                normalizedPage, normalizedPageSize, totalItems);
        }

        return new SellerPersonLinkCandidatesReport(
            allSellers.Count, linkedCount, allSellers.Count - linkedCount,
            exactCount, ambiguousCount, nameOnlyCount, noMatchCount, items,
            Page: 1, PageSize: totalItems, TotalItems: totalItems);
    }

    /// <summary>Explicitly links a seller to an existing Person (marking IsSupplier additively) or creates a supplier-only Person without login.</summary>
    public async Task<SellerPersonLinkResult> LinkAsync(Guid sellerId, SellerLinkPersonRequest request, Guid actorId, CancellationToken cancellationToken = default)
    {
        if (request.CreateNewPerson && request.PersonId is not null)
            throw new PurchasingException(400, "Choose either an existing person or create a new person, not both.");
        if (!request.CreateNewPerson && request.PersonId is null)
            throw new PurchasingException(400, "Choose an existing person or set CreateNewPerson to true.");

        await using var _ = await purchases.AcquireSellerCoordinationLockAsync(sellerId, cancellationToken);

        var current = await sellers.GetAsync(sellerId, includeNationalId: false, cancellationToken);
        if (request.RowVersion is long rv && current.RowVersion != rv)
            throw new PurchasingException(409, "The seller was changed by another user.");

        if (request.PersonId is Guid targetPersonId)
        {
            if (current.PersonId == targetPersonId)
            {
                var existingPerson = await people.MarkAsSupplierAsync(targetPersonId, cancellationToken);
                return new SellerPersonLinkResult(current, existingPerson, LinkedNow: false);
            }
            if (current.PersonId is Guid otherId && otherId != targetPersonId)
                throw new PurchasingException(409, "This seller is already linked to another person. Unlink first.");

            var snapshot = await people.GetPersonAsync(targetPersonId, cancellationToken);
            if (!snapshot.IsActive)
                throw new PurchasingException(409, "Cannot link a seller to an inactive person.");
            var (linkedSeller, linkedNow) = await sellers.LinkPersonAsync(sellerId, targetPersonId, actorId, request.RowVersion, cancellationToken);
            try
            {
                var marked = await people.MarkAsSupplierAsync(targetPersonId, cancellationToken);
                return new SellerPersonLinkResult(linkedSeller, marked, linkedNow);
            }
            catch
            {
                if (linkedNow)
                {
                    try { await sellers.UnlinkPersonAsync(sellerId, linkedSeller.RowVersion, CancellationToken.None); }
                    catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not unlink seller {SellerId} after MarkAsSupplierAsync failed for person {PersonId}.", sellerId, targetPersonId); }
                }
                throw;
            }
        }

        // CreateNewPerson == true: idempotent under seller lock so concurrent calls never create duplicate orphan Person records.
        if (current.PersonId is Guid alreadyLinkedId)
        {
            var existingPerson = await people.GetPersonAsync(alreadyLinkedId, cancellationToken);
            return new SellerPersonLinkResult(current, existingPerson, LinkedNow: false);
        }

        var createdPerson = await people.CreateSupplierPersonAsync(current.Name, current.Phone, cancellationToken);
        try
        {
            var (updatedSeller, createdLink) = await sellers.LinkPersonAsync(sellerId, createdPerson.PersonId, actorId, request.RowVersion, cancellationToken);
            return new SellerPersonLinkResult(updatedSeller, createdPerson, createdLink);
        }
        catch
        {
            try { await people.DeactivateOrphanSupplierPersonAsync(createdPerson.PersonId, CancellationToken.None); }
            catch (Exception ex) { _logger.LogCritical(ex, "Compensation failed: could not deactivate orphan supplier person {PersonId} for seller {SellerId}.", createdPerson.PersonId, sellerId); }
            throw;
        }
    }

    /// <summary>Reversibly unlinks a seller from its Person without deleting historical purchases, sales, or audit records.</summary>
    public async Task<SellerView> UnlinkAsync(Guid sellerId, long rowVersion, CancellationToken cancellationToken = default)
    {
        await using var _ = await purchases.AcquireSellerCoordinationLockAsync(sellerId, cancellationToken);
        return await sellers.UnlinkPersonAsync(sellerId, rowVersion, cancellationToken);
    }
}
