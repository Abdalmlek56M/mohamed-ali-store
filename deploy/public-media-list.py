#!/usr/bin/python3 -I
"""Write only published WebP object keys to stdout for a one-time, private R2 rehearsal."""
import json
from pathlib import Path
import re
import sys
import time
from urllib.parse import quote
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler


class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Unexpected redirect from local catalog")


OPENER = build_opener(ProxyHandler({}), LocalOnly())
PAIR = r"[0-9a-f]{32}/[0-9a-f]{32}"


def read(path):
    with OPENER.open("http://127.0.0.1:8181/api/v1/" + path, timeout=12) as response:
        return json.load(response)


def published(get):
    keys = set()

    def add(prefix, value, thumb=False):
        pattern = r"[0-9a-f]{32}" if prefix == "settings/store" else PAIR
        if not value or not re.fullmatch(prefix + "/" + pattern + ("-thumb" if thumb else "") + r"\.webp", value):
            raise ValueError("Unexpected media key")
        keys.add(value)

    def catalog():
        slugs = set()
        total = None
        for page in range(1, 101):
            data = get(f"store/items?page={page}&pageSize=60")
            if total is None:
                total = data["total"]
            if data["total"] != total or data["page"] != page:
                raise ValueError("Catalog changed during inventory")
            for item in data["items"]:
                if not item["slug"] or item["slug"] in slugs:
                    raise ValueError("Invalid public item")
                slugs.add(item["slug"])
            if len(slugs) == total:
                return slugs
        raise ValueError("Inventory incomplete. Review size before continuing.")

    items = catalog()
    if not items:
        raise ValueError("Empty public catalog")
    for slug in sorted(items):
        item = get("store/items/" + quote(slug, safe=""))
        if item["slug"] != slug:
            raise ValueError("Catalog item changed")
        for photo in item["photos"]:
            add("products", photo["storageKey"])
            add("products", photo["thumbnailStorageKey"], thumb=True)
    for banner in get("content/banners"):
        for field in ("imageStorageKey", "mobileImageStorageKey"):
            if banner.get(field):
                add("banners", banner[field])
    for brand in get("catalog/brands"):
        if brand["isActive"] and brand.get("logoStorageKey"):
            add("brands", brand["logoStorageKey"])

    def categories(nodes):
        for node in nodes:
            if node["isEffectivelyActive"]:
                if node.get("iconStorageKey"):
                    add("categories", node["iconStorageKey"])
                categories(node.get("children") or [])

    categories(get("catalog/categories"))
    logo = get("storefront/settings").get("storeLogoKey")
    if logo:
        add("settings/store", logo)
    if catalog() != items:
        raise ValueError("Catalog changed during inventory")
    return sorted(keys)


def checked_files(root, keys):
    for key in keys:
        path = root / key
        if path.resolve(strict=True) != path or not path.is_file():
            raise ValueError("Unexpected link or missing file")
        with path.open("rb") as source:
            header = source.read(12)
            if header[:4] != b"RIFF" or header[8:] != b"WEBP":
                raise ValueError("Invalid WebP header")
    return keys


if __name__ == "__main__":
    def paced(path):
        time.sleep(0.1)
        return read(path)
    for key in checked_files(Path(sys.argv[1]).resolve(strict=True), published(paced)):
        print(key)
