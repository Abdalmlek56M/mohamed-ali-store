using System.Text.Json;
using HardwareStore.Modules.Auditing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HardwareStore.Modules.Storefront;

/// <summary>
/// Manages the unified Storefront Customizer lifecycle:
/// draft editing (isolated from live visitors), conscious publishing with revision history, and version rollback.
/// </summary>
public sealed class StorefrontCustomizerService(
    IDbContextFactory<StorefrontDbContext> contextFactory,
    ISecurityAuditTransactionWriter auditWriter,
    TimeProvider timeProvider)
{
    private const int MaxRevisionHistory = 25;

    public async Task<StorefrontLayoutPublicView> GetPublicAsync(bool previewDraft, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var state = await db.StorefrontLayoutStates.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == StorefrontLayoutState.SingletonId, cancellationToken);

        if (state is null)
        {
            var controls = await LoadLegacyControlsAsync(db, cancellationToken);
            return new StorefrontLayoutPublicView(
                Config: StorefrontLayoutConfig.Default(controls),
                Version: 1,
                IsDraftPreview: false,
                PublishedAtUtc: null);
        }

        if (previewDraft && !string.IsNullOrWhiteSpace(state.DraftJson))
        {
            return new StorefrontLayoutPublicView(
                Config: StorefrontLayoutJson.Deserialize(state.DraftJson),
                Version: state.PublishedVersion,
                IsDraftPreview: true,
                PublishedAtUtc: state.DraftUpdatedAtUtc ?? state.PublishedAtUtc);
        }

        return new StorefrontLayoutPublicView(
            Config: StorefrontLayoutJson.Deserialize(state.PublishedJson),
            Version: state.PublishedVersion,
            IsDraftPreview: false,
            PublishedAtUtc: state.PublishedAtUtc);
    }

    public async Task<StorefrontCustomizerAdminView> GetAdminAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var state = await db.StorefrontLayoutStates.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == StorefrontLayoutState.SingletonId, cancellationToken);

        if (state is null)
        {
            var controls = await LoadLegacyControlsAsync(db, cancellationToken);
            return new StorefrontCustomizerAdminView(
                Published: StorefrontLayoutConfig.Default(controls),
                Draft: null,
                HasDraft: false,
                PublishedVersion: 1,
                PublishedAtUtc: null,
                DraftUpdatedAtUtc: null,
                RowVersion: 0,
                Revisions: []);
        }

        var revisions = await LoadRevisionsAsync(db, cancellationToken);
        return ToAdminView(state, revisions);
    }

    public async Task<StorefrontCustomizerAdminView> SaveDraftAsync(
        StorefrontLayoutConfig? config, long rowVersion, Guid actorUserId, CancellationToken cancellationToken = default)
    {
        if (config is null)
            throw new StorefrontException(400, "Layout configuration is required.");
        var normalized = config.Normalize();

        return await MutateAsync(rowVersion, actorUserId, "Storefront.LayoutDraftSaved", new { action = "saveDraft" },
            (state, _, now) =>
            {
                state.DraftJson = StorefrontLayoutJson.Serialize(normalized);
                state.DraftUpdatedAtUtc = now;
                state.DraftUpdatedByUserId = actorUserId;
                return Task.CompletedTask;
            }, cancellationToken);
    }

    public async Task<StorefrontCustomizerAdminView> DiscardDraftAsync(
        long rowVersion, Guid actorUserId, CancellationToken cancellationToken = default)
    {
        return await MutateAsync(rowVersion, actorUserId, "Storefront.LayoutDraftDiscarded", new { action = "discardDraft" },
            (state, _, _) =>
            {
                state.DraftJson = null;
                state.DraftUpdatedAtUtc = null;
                state.DraftUpdatedByUserId = null;
                return Task.CompletedTask;
            }, cancellationToken);
    }

    public async Task<StorefrontCustomizerAdminView> PublishAsync(
        StorefrontLayoutConfig? config, string? note, long rowVersion, Guid actorUserId, CancellationToken cancellationToken = default)
    {
        var cleanNote = ContentText.Optional(note, 300, "Publish note");
        var explicitConfig = config?.Normalize();

        return await MutateAsync(rowVersion, actorUserId, "Storefront.LayoutPublished", new { note = cleanNote },
            async (state, db, now) =>
            {
                var nextConfig = explicitConfig
                    ?? (string.IsNullOrWhiteSpace(state.DraftJson)
                        ? StorefrontLayoutJson.Deserialize(state.PublishedJson)
                        : StorefrontLayoutJson.Deserialize(state.DraftJson));

                var serialized = StorefrontLayoutJson.Serialize(nextConfig);
                var hasAnyRevision = await db.StorefrontLayoutRevisions.AnyAsync(cancellationToken);
                if (!hasAnyRevision)
                {
                    // Snapshot the previous published layout as v1 so rollback to initial state is always possible.
                    db.StorefrontLayoutRevisions.Add(new StorefrontLayoutRevision
                    {
                        Id = Guid.CreateVersion7(),
                        VersionNumber = state.PublishedVersion,
                        ConfigJson = state.PublishedJson,
                        Note = "Initial baseline",
                        PublishedByUserId = state.PublishedByUserId,
                        PublishedAtUtc = state.PublishedAtUtc
                    });
                }

                var nextVersion = state.PublishedVersion + 1;
                state.PublishedJson = serialized;
                state.PublishedVersion = nextVersion;
                state.PublishedAtUtc = now;
                state.PublishedByUserId = actorUserId;
                state.DraftJson = null;
                state.DraftUpdatedAtUtc = null;
                state.DraftUpdatedByUserId = null;

                db.StorefrontLayoutRevisions.Add(new StorefrontLayoutRevision
                {
                    Id = Guid.CreateVersion7(),
                    VersionNumber = nextVersion,
                    ConfigJson = serialized,
                    Note = cleanNote,
                    PublishedByUserId = actorUserId,
                    PublishedAtUtc = now
                });

                await SyncLegacyControlsAsync(db, nextConfig, now, cancellationToken);
            }, cancellationToken);
    }

    public async Task<StorefrontCustomizerAdminView> RollbackAsync(
        int targetVersion, long rowVersion, Guid actorUserId, CancellationToken cancellationToken = default)
    {
        if (targetVersion < 1)
            throw new StorefrontException(400, "Target version is invalid.");

        return await MutateAsync(rowVersion, actorUserId, "Storefront.LayoutRolledBack", new { targetVersion },
            async (state, db, now) =>
            {
                var revision = await db.StorefrontLayoutRevisions.AsNoTracking()
                    .SingleOrDefaultAsync(r => r.VersionNumber == targetVersion, cancellationToken)
                    ?? throw new StorefrontException(404, $"Layout revision v{targetVersion} was not found.");

                var restored = StorefrontLayoutJson.Deserialize(revision.ConfigJson);
                var serialized = StorefrontLayoutJson.Serialize(restored);
                var nextVersion = state.PublishedVersion + 1;

                state.PublishedJson = serialized;
                state.PublishedVersion = nextVersion;
                state.PublishedAtUtc = now;
                state.PublishedByUserId = actorUserId;
                state.DraftJson = null;
                state.DraftUpdatedAtUtc = null;
                state.DraftUpdatedByUserId = null;

                db.StorefrontLayoutRevisions.Add(new StorefrontLayoutRevision
                {
                    Id = Guid.CreateVersion7(),
                    VersionNumber = nextVersion,
                    ConfigJson = serialized,
                    Note = $"Rollback to v{targetVersion}",
                    PublishedByUserId = actorUserId,
                    PublishedAtUtc = now
                });

                await SyncLegacyControlsAsync(db, restored, now, cancellationToken);
            }, cancellationToken);
    }

    private async Task<StorefrontCustomizerAdminView> MutateAsync(
        long expectedRowVersion,
        Guid actorUserId,
        string auditEvent,
        object metadata,
        Func<StorefrontLayoutState, StorefrontDbContext, DateTimeOffset, Task> apply,
        CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();

        var state = await db.StorefrontLayoutStates
            .SingleOrDefaultAsync(x => x.Id == StorefrontLayoutState.SingletonId, cancellationToken);

        if (state is null)
        {
            if (expectedRowVersion != 0)
                throw new StorefrontException(409, "Storefront layout was modified by another user.");

            var controls = await LoadLegacyControlsAsync(db, cancellationToken);
            state = new StorefrontLayoutState
            {
                Id = StorefrontLayoutState.SingletonId,
                PublishedJson = StorefrontLayoutJson.Serialize(StorefrontLayoutConfig.Default(controls)),
                PublishedVersion = 1,
                PublishedAtUtc = now,
                RowVersion = 0
            };
            db.StorefrontLayoutStates.Add(state);
        }
        else if (state.RowVersion != expectedRowVersion)
        {
            throw new StorefrontException(409, "Storefront layout was modified by another user.");
        }

        await apply(state, db, now);
        state.RowVersion++;

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new StorefrontException(409, "Storefront layout was modified by another user.");
        }

        await auditWriter.WriteAsync(
            new SecurityAuditEntry(
                auditEvent,
                "Succeeded",
                "User",
                ActorUserAccountId: actorUserId,
                SafeMetadata: JsonSerializer.Serialize(metadata)),
            db.Database.GetDbConnection(),
            transaction.GetDbTransaction(),
            cancellationToken);

        await transaction.CommitAsync(cancellationToken);

        var revisions = await LoadRevisionsAsync(db, cancellationToken);
        return ToAdminView(state, revisions);
    }

    private static async Task SyncLegacyControlsAsync(
        StorefrontDbContext db, StorefrontLayoutConfig config, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var settings = await db.StoreSettings.SingleOrDefaultAsync(cancellationToken);
        if (settings is null) return;

        var homepage = config.Homepage ?? HomepageLayoutConfig.Default();
        var builtInSections = (homepage.Sections ?? [])
            .Where(s => s.Type == CustomizerSectionType.BuiltIn && StorefrontLayoutConfig.ValidBuiltInSectionKeys.Contains(s.Id))
            .Select(s => new HomepageSection { Key = s.Id, Visible = s.Visible })
            .ToArray();

        settings.Controls = (settings.Controls with
        {
            HeroLayout = homepage.HeroLayout,
            HomepageSections = builtInSections.Length > 0 ? builtInSections : settings.Controls.HomepageSections
        }).WithResolvedSections();
        settings.UpdatedAtUtc = now;
        settings.RowVersion++;
    }

    private static async Task<StoreControlSettings?> LoadLegacyControlsAsync(StorefrontDbContext db, CancellationToken cancellationToken) =>
        await db.StoreSettings.AsNoTracking().Select(s => s.Controls).SingleOrDefaultAsync(cancellationToken);

    private static async Task<IReadOnlyList<StorefrontLayoutRevisionSummary>> LoadRevisionsAsync(
        StorefrontDbContext db, CancellationToken cancellationToken) =>
        await db.StorefrontLayoutRevisions.AsNoTracking()
            .OrderByDescending(r => r.VersionNumber)
            .Take(MaxRevisionHistory)
            .Select(r => new StorefrontLayoutRevisionSummary(r.Id, r.VersionNumber, r.Note, r.PublishedByUserId, r.PublishedAtUtc))
            .ToListAsync(cancellationToken);

    private static StorefrontCustomizerAdminView ToAdminView(
        StorefrontLayoutState state, IReadOnlyList<StorefrontLayoutRevisionSummary> revisions)
    {
        var published = StorefrontLayoutJson.Deserialize(state.PublishedJson);
        var draft = string.IsNullOrWhiteSpace(state.DraftJson) ? null : StorefrontLayoutJson.Deserialize(state.DraftJson);
        return new StorefrontCustomizerAdminView(
            Published: published,
            Draft: draft,
            HasDraft: draft is not null,
            PublishedVersion: state.PublishedVersion,
            PublishedAtUtc: state.PublishedAtUtc,
            DraftUpdatedAtUtc: state.DraftUpdatedAtUtc,
            RowVersion: state.RowVersion,
            Revisions: revisions);
    }
}
