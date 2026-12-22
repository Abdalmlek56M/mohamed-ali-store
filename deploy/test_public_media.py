import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("media", Path(__file__).with_name("public-media-list.py"))
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)
PREFIX = "products/" + "a"*32 + "/" + "b"*32
PHOTO = PREFIX + ".webp"
THUMB = PREFIX + "-thumb.webp"


class PublicMediaTests(unittest.TestCase):
    def setUp(self):
        self.api = {
            "store/items?page=1&pageSize=60": dict(page=1, total=1, items=[dict(slug="gpu")]),
            "store/items/gpu": dict(slug="gpu", photos=[dict(storageKey=PHOTO, thumbnailStorageKey=THUMB,
                                                              originalStorageKey="private/secret.webp")]),
            "content/banners": [], "catalog/brands": [dict(isActive=False, logoStorageKey="ignore")],
            "catalog/categories": [], "storefront/settings": dict(watermarkSourceKey="ignore"),
        }

    def test_only_public_variants(self):
        self.assertEqual(media.published(self.api.__getitem__), sorted([PHOTO, THUMB]))

    def test_reject_private_source_and_wrong_prefix(self):
        for invalid in ("private/test.webp", "../" + PHOTO, PREFIX + ".original.webp", THUMB):
            self.api["store/items/gpu"]["photos"][0]["storageKey"] = invalid
            with self.assertRaises(ValueError):
                media.published(self.api.__getitem__)

    def test_empty_and_duplicate_catalog(self):
        for rows in ([], [dict(slug="gpu")]*2):
            self.api["store/items?page=1&pageSize=60"] = dict(page=1, total=len(rows), items=rows)
            with self.assertRaises(ValueError):
                media.published(self.api.__getitem__)

    def test_fake_webp_refused(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d).resolve() / PHOTO
            path.parent.mkdir(parents=True)
            path.write_bytes(b"not an image")
            with self.assertRaises(ValueError):
                media.checked_files(Path(d).resolve(), [PHOTO])


if __name__ == "__main__":
    unittest.main()
