using HardwareStore.Modules.Catalog;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class ContentMediaPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Upload_metadata_replace_and_usage_guarded_delete()
    {
        var database = await fixture.CreateDatabaseAsync();
        var media = new ContentMediaService(
            new CatalogFactory(database.ConnectionString),
            new FakeMediaStorage(),
            TimeProvider.System,
            []);

        var asset = await media.UploadAsync(
            new CatalogImageUpload(Stream.Null, 10, "test.png", "image/png"),
            new ContentMediaMetadataInput("صورة", "Image", "نص بديل", "Alt text", null, null, "hero, gpu", 0),
            Guid.NewGuid());
        Assert.Equal(1200, asset.Width);
        Assert.Equal(new[] { "hero", "gpu" }, asset.Tags);
        var page = await media.ListAsync("gpu", 1, 10);
        Assert.Single(page.Items);

        var updated = await media.UpdateMetadataAsync(
            asset.Id,
            new ContentMediaMetadataInput("صورة", "Image", "نص بديل", "Alt text", "تعليق", "Caption", "hero", asset.RowVersion));
        Assert.Equal("Caption", updated.CaptionEn);
        var staleUpdate = await Assert.ThrowsAsync<CatalogConflictException>(() =>
            media.UpdateMetadataAsync(
                asset.Id,
                new ContentMediaMetadataInput("x", "x", "x", "x", null, null, null, asset.RowVersion)));
        Assert.Equal(409, staleUpdate.StatusCode);

        var staleReplace = await Assert.ThrowsAsync<CatalogConflictException>(() =>
            media.ReplaceImageAsync(
                asset.Id,
                new CatalogImageUpload(Stream.Null, 10, "stale.png", "image/png"),
                asset.RowVersion));
        Assert.Equal(409, staleReplace.StatusCode);

        var staleDelete = await Assert.ThrowsAsync<CatalogConflictException>(() =>
            media.DeleteAsync(asset.Id, asset.RowVersion, Guid.NewGuid()));
        Assert.Equal(409, staleDelete.StatusCode);

        var replaced = await media.ReplaceImageAsync(
            asset.Id,
            new CatalogImageUpload(Stream.Null, 10, "new.png", "image/png"),
            updated.RowVersion);
        Assert.Equal(updated.RowVersion + 1, replaced.RowVersion);
        Assert.NotEqual(asset.StorageKey, replaced.StorageKey);

        await media.RegisterAsync("Article", Guid.NewGuid(), "Published article", [replaced.StorageKey, replaced.StorageKey], true);
        await Assert.ThrowsAsync<ContentMediaInUseException>(() =>
            media.DeleteAsync(asset.Id, replaced.RowVersion, Guid.NewGuid()));
        Assert.Single(await media.ListUsagesAsync(asset.Id));

        var otherArticle = Guid.NewGuid();
        await media.RegisterAsync("Article", otherArticle, "Draft article", [replaced.StorageKey], false);
        Assert.Equal(2, (await media.ListUsagesAsync(asset.Id)).Count);
        await media.ClearAsync("Article", otherArticle);
        Assert.Single(await media.ListUsagesAsync(asset.Id));

        // Clearing the published reference releases the delete guard.
        await media.ClearAsync("Article", (await media.ListUsagesAsync(asset.Id))[0].ReferenceId);
        await media.DeleteAsync(asset.Id, replaced.RowVersion, Guid.NewGuid());
        Assert.Empty((await media.ListAsync(null, 1, 10)).Items);
    }

    [Fact]
    public async Task Failed_database_purge_leaves_media_and_does_not_report_a_committed_deletion()
    {
        var database = await fixture.CreateDatabaseAsync();
        var storage = new FakeMediaStorage();
        var factory = new CatalogFactory(database.ConnectionString);
        var media = new ContentMediaService(factory, storage, TimeProvider.System, []);
        var trash = new ContentMediaTrashSource(factory, storage,
            new CatalogMediaMaintenanceService(factory, storage, new() { RootPath = "." }, TimeProvider.System, []));
        var actor = Guid.NewGuid();
        var asset = await media.UploadAsync(
            new CatalogImageUpload(Stream.Null, 10, "kept.png", "image/png"),
            new ContentMediaMetadataInput("صورة", "Image", "وصف", "Description", null, null, null, 0), actor);
        await media.DeleteAsync(asset.Id, asset.RowVersion, actor);
        await using var db = factory.CreateDbContext();
        await db.Database.ExecuteSqlRawAsync("CREATE TABLE phase12_keep_asset (asset_id uuid REFERENCES content_media_assets(id))");
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO phase12_keep_asset VALUES ({asset.Id})");
        var committed = new List<Guid>();
        Task Record(Guid id) { committed.Add(id); return Task.CompletedTask; }
        await Assert.ThrowsAsync<DbUpdateException>(() => trash.PurgeAsync(asset.Id, onCommitted: Record));
        Assert.Empty(committed);
        Assert.Empty(storage.Deleted);
        Assert.Equal(asset.Id, Assert.Single(await trash.ListAsync()).Id);
        await db.Database.ExecuteSqlRawAsync("DELETE FROM phase12_keep_asset");
        await trash.PurgeAsync(asset.Id, onCommitted: Record);
        Assert.Equal([asset.Id], committed);
        Assert.Equal([asset.StorageKey], storage.Deleted);
    }

    [Fact]
    public async Task A_deleted_asset_goes_to_the_trash_and_can_be_restored_or_purged_with_its_files()
    {
        var database = await fixture.CreateDatabaseAsync();
        var storage = new FakeMediaStorage();
        var factory = new CatalogFactory(database.ConnectionString);
        var media = new ContentMediaService(factory, storage, TimeProvider.System, []);
        var trash = new ContentMediaTrashSource(factory, storage,
            new CatalogMediaMaintenanceService(factory, storage, new() { RootPath = "." }, TimeProvider.System, []));
        var asset = await media.UploadAsync(
            new CatalogImageUpload(Stream.Null, 10, "trash.png", "image/png"),
            new ContentMediaMetadataInput("للمسح", "To trash", "وصف", "Description", null, null, null, 0),
            Guid.NewGuid());
        var actor = Guid.NewGuid();

        await media.DeleteAsync(asset.Id, asset.RowVersion, actor);

        Assert.Empty((await media.ListAsync(null, 1, 10)).Items);
        var listed = Assert.Single(await trash.ListAsync());
        Assert.Equal((asset.Id, "للمسح", actor), (listed.Id, listed.Label, listed.DeletedByUserId));
        await Assert.ThrowsAsync<ContentMediaNotFoundException>(() => media.DeleteAsync(asset.Id, asset.RowVersion + 1, actor));

        await trash.RestoreAsync(asset.Id);
        Assert.Single((await media.ListAsync(null, 1, 10)).Items);
        Assert.Empty(await trash.ListAsync());
        await Assert.ThrowsAsync<ContentMediaNotFoundException>(() => trash.RestoreAsync(asset.Id));

        var restored = Assert.Single((await media.ListAsync(null, 1, 10)).Items);
        await media.DeleteAsync(asset.Id, restored.RowVersion, actor);
        Assert.Empty(await trash.PurgeExpiredAsync(DateTimeOffset.UtcNow.AddDays(-30)));
        Assert.Empty(storage.Deleted);
        Assert.Equal([asset.Id], await trash.PurgeExpiredAsync(DateTimeOffset.UtcNow.AddMinutes(1)));
        Assert.Equal([asset.StorageKey], storage.Deleted);
        Assert.Empty(await trash.ListAsync());
        await using var db = factory.CreateDbContext();
        Assert.False(await db.ContentMediaAssets.IgnoreQueryFilters().AnyAsync(item => item.Id == asset.Id));
    }

    [Fact]
    public async Task External_reference_guard_blocks_generic_media_deletion_and_is_listed()
    {
        var database = await fixture.CreateDatabaseAsync();
        var guard = new FakeReferenceGuard();
        var media = new ContentMediaService(
            new CatalogFactory(database.ConnectionString),
            new FakeMediaStorage(),
            TimeProvider.System,
            [guard]);

        var asset = await media.UploadAsync(
            new CatalogImageUpload(Stream.Null, 10, "guarded.png", "image/png"),
            new ContentMediaMetadataInput("محمي", "Guarded", "وصف", "Description", null, null, "guard", 0),
            Guid.NewGuid());

        var usages = await media.ListUsagesAsync(asset.Id);
        var usage = Assert.Single(usages);
        Assert.Equal("Retail.InventoryUnit", usage.ReferenceType);
        Assert.Contains("historical", usage.ReferenceTitle, StringComparison.OrdinalIgnoreCase);

        var error = await Assert.ThrowsAsync<ContentMediaInUseException>(() =>
            media.DeleteAsync(asset.Id, asset.RowVersion, Guid.NewGuid()));
        Assert.Contains("historical", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Real_storage_replace_uses_new_immutable_key_preserves_old_on_conflict_escapes_search_and_rejects_html_tags()
    {
        var database = await fixture.CreateDatabaseAsync();
        var root = Path.Combine(Path.GetTempPath(), "mas-content-media-" + Guid.NewGuid().ToString("N"));
        try
        {
            var options = new CatalogMediaOptions { RootPath = root };
            var storage = new LocalCatalogMediaStorage(options, new SkiaCatalogImageProcessor(options));
            var factory = new CatalogFactory(database.ConnectionString);
            var media = new ContentMediaService(factory, storage, TimeProvider.System, []);

            static CatalogImageUpload PngUpload()
            {
                using var bmp = new SkiaSharp.SKBitmap(64, 48);
                bmp.Erase(SkiaSharp.SKColors.Teal);
                using var img = SkiaSharp.SKImage.FromBitmap(bmp);
                var bytes = img.Encode(SkiaSharp.SKEncodedImageFormat.Png, 100)!.ToArray();
                return new CatalogImageUpload(new MemoryStream(bytes), bytes.Length, "c.png", "image/png");
            }

            // HTML in tags is rejected
            await Assert.ThrowsAsync<CatalogValidationException>(() => media.UploadAsync(
                PngUpload(),
                new ContentMediaMetadataInput("عنوان", "Title", "وصف", "Alt", null, null, "safe,<script>", 0),
                Guid.NewGuid()));

            var first = await media.UploadAsync(
                PngUpload(),
                new ContentMediaMetadataInput("خصم 50%", "50% Off", "بديل", "Alt", null, null, "tag_one", 0),
                Guid.NewGuid());
            await media.UploadAsync(
                PngUpload(),
                new ContentMediaMetadataInput("خصم 500", "500 Off", "بديل", "Alt", null, null, "tagXone", 0),
                Guid.NewGuid());

            // Search escapes % and _ literally
            Assert.Equal(first.Id, Assert.Single((await media.ListAsync("50%", 1, 10)).Items).Id);
            Assert.Equal(first.Id, Assert.Single((await media.ListAsync("tag_one", 1, 10)).Items).Id);

            // Replace produces a NEW StorageKey (immutable cache safe) and removes old unreferenced files
            var oldKey = first.StorageKey;
            var oldThumb = first.ThumbnailStorageKey;
            var oldOrig = CatalogMediaKeys.OriginalKeyFor(oldKey);
            Assert.True(storage.Exists(oldKey));

            var replaced = await media.ReplaceImageAsync(first.Id, PngUpload(), first.RowVersion);
            Assert.NotEqual(oldKey, replaced.StorageKey);
            Assert.True(storage.Exists(replaced.StorageKey));
            Assert.False(storage.Exists(oldKey));
            Assert.False(storage.Exists(oldThumb));
            Assert.False(storage.Exists(oldOrig));

            // Stale RowVersion on replace returns 409 and preserves current live file untouched
            var conflict = await Assert.ThrowsAsync<CatalogConflictException>(() =>
                media.ReplaceImageAsync(first.Id, PngUpload(), first.RowVersion));
            Assert.Equal(409, conflict.StatusCode);
            Assert.True(storage.Exists(replaced.StorageKey));

            // Replace when old key IS referenced by a guard keeps old file on disk
            var guardedMedia = new ContentMediaService(factory, storage, TimeProvider.System, [new FakeReferenceGuard()]);
            var guardedKey = replaced.StorageKey;
            var replacedAgain = await guardedMedia.ReplaceImageAsync(first.Id, PngUpload(), replaced.RowVersion);
            Assert.NotEqual(guardedKey, replacedAgain.StorageKey);
            Assert.True(storage.Exists(guardedKey));
            Assert.True(storage.Exists(replacedAgain.StorageKey));

            // UploadAsync cleans up files from disk if DB persistence fails
            var failingFactory = new CatalogFactory("Host=127.0.0.1;Port=1;Database=invalid;Username=none;Password=none;Timeout=1");
            var failingMedia = new ContentMediaService(failingFactory, storage, TimeProvider.System, []);
            var filesBeforeFail = (await storage.ListFilesAsync()).Count;
            await Assert.ThrowsAnyAsync<Exception>(() => failingMedia.UploadAsync(
                PngUpload(),
                new ContentMediaMetadataInput("فشل", "Fail", "بديل", "Alt", null, null, null, 0),
                Guid.NewGuid()));
            Assert.Equal(filesBeforeFail, (await storage.ListFilesAsync()).Count);
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private sealed class FakeReferenceGuard : IMediaReferenceGuard
    {
        private readonly Guid _entityId = Guid.NewGuid();

        public Task<IReadOnlyList<MediaReferenceInfo>> FindReferencesAsync(
            string storageKey,
            CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<MediaReferenceInfo>>(
            [
                new MediaReferenceInfo("Retail", "InventoryUnit", _entityId,
                    "Inventory unit keeps this image as a historical purchase snapshot.")
            ]);
    }

    private sealed class CatalogFactory(string connectionString)
        : IDbContextFactory<CatalogDbContext>
    {
        public CatalogDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(connectionString).Options);
    }

    private sealed class FakeMediaStorage : ICatalogMediaStorage
    {
        public Task<CatalogStoredMedia> SaveImageAsync(
            Guid productId, Guid imageId, CatalogImageUpload image, ImageWatermark? watermark = null,
            CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<string> SaveAssetImageAsync(
            string collection, Guid ownerId, Guid assetId, CatalogImageUpload image,
            CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<CatalogStoredMedia> SaveContentImageAsync(
            Guid assetId, CatalogImageUpload image, bool replace, ImageWatermark? watermark = null,
            CancellationToken cancellationToken = default)
        {
            var fileId = replace ? Guid.CreateVersion7() : assetId;
            return Task.FromResult(new CatalogStoredMedia(
                $"content/{assetId:N}/{fileId:N}.webp",
                $"content/{assetId:N}/{fileId:N}-thumb.webp",
                $"content/{assetId:N}/{fileId:N}.original",
                1200,
                800,
                400,
                267,
                2048));
        }

        public Task<string> SaveSettingsLogoAsync(
            string kind, CatalogImageUpload image, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<string> SavePrivateImageAsync(
            string area, Guid ownerId, CatalogImageUpload image, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public bool Exists(string storageKey) => false;

        public Stream OpenRead(string storageKey) => Stream.Null;
        public List<string> Deleted { get; } = [];

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            Deleted.Add(storageKey);
            return Task.CompletedTask;
        }
        public Task<IReadOnlyList<StoredMediaFile>> ListFilesAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<StoredMediaFile>>([]);
        public Task DeleteStorageKeyAsync(string storageKey, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }
}
