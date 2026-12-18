import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const SRC = join(import.meta.dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const ALL_FILES = sources(SRC).map((path) => ({
  name: relative(SRC, path).replaceAll("\\", "/"),
  lines: readFileSync(path, "utf8").split(/\r?\n/)
}));

const TSX_FILES = ALL_FILES.filter((file) => file.name.endsWith(".tsx"));

const STATUS_COMPONENTS = new Set([
  "components/ds/Badge.tsx",
  "components/ds/StatusBadge.tsx",
  "components/ds/ConditionBadge.tsx",
  "components/ds/StockLine.tsx"
]);

const RADIO_OWNERS = new Set([
  "components/ds/Radio.tsx",
  "components/ds/ChoiceTile.tsx",
  "features/admin/pos/pos-parts.tsx",
  "features/product/PurchasePanel.tsx",
  "features/tracking/RatingForm.tsx"
]);

function violations(
  test: (line: string, name: string) => boolean,
  skip: (name: string) => boolean = () => false,
  files = TSX_FILES
): string[] {
  return files.filter((file) => !skip(file.name)).flatMap((file) =>
    file.lines.flatMap((line, index) => (test(line, file.name) ? [`${file.name}:${index + 1}`] : []))
  );
}

describe("design system guardrails", () => {
  it("never imports from the retired components/ui directory", () => {
    assert.deepEqual(
      violations((line) => /@\/components\/ui\//.test(line), (name) => name === "components/ds/kit-rules.test.ts", ALL_FILES),
      []
    );
  });

  it("never uses retired legacy CSS tokens or classes anywhere in TSX", () => {
    const retired =
      /\b(bg|text|border|outline|ring|divide)-(canvas|panel|panel-raised|line|line-strong|fg|muted|blue|blue-hover|blue-soft|blue-text|on-blue|danger-text|error|error-text|paper|carbon|on-carbon|chrome|ink|ink-muted|orange|orange-soft|orange-text|input-line)\b|\b(rounded-card|rounded-control|rounded-panel|shadow-soft|shadow-lift|tag-cut|ticket-frame|diagonal-divider|tab-diagonal|btn-off|choice-card|surface-strong|accent-strong|type-page-title|type-section-title|type-label|type-value|price-num|fade-instant)\b/;
    assert.deepEqual(violations((line) => retired.test(line)), []);
  });

  it("styles a disabled state only in the kit (no dimmed copies with disabled:opacity)", () => {
    assert.deepEqual(violations((line) => line.includes("disabled:opacity-")), []);
  });

  it("sizes h2 and h3 headings with the type scale, not ad-hoc sizes", () => {
    const adHoc = /<h[23][^>]*className="[^"]*(text-\[\d|text-(base|lg|xl|2xl|3xl|4xl)\b)/;
    assert.deepEqual(violations((line) => adHoc.test(line), (name) => name.startsWith("features/admin/") || name.startsWith("app/[locale]/kit/")), []);
  });

  it("shows every status, availability and condition through ds/Badge, StatusBadge, StockLine or ConditionBadge", () => {
    const small = /rounded-(full|\[4px\]|sm)/;
    const shape = /px-\d(\.5)?/;
    const text = /text-(xs|\[1[01]px\])/;
    const statusColour = /bg-success|bg-danger(?![/-])|text-success|border-success/;
    const handMade = (line: string) => small.test(line) && shape.test(line) && text.test(line) && statusColour.test(line);
    assert.deepEqual(
      violations(handMade, (name) => STATUS_COMPONENTS.has(name) || name.startsWith("app/[locale]/kit/")),
      []
    );
  });

  it("builds every storefront choice between options from ds/ChoiceTile or ds/Radio, never hand-made radios", () => {
    assert.deepEqual(
      violations((line) => line.includes('type="radio"'), (name) => name.startsWith("features/admin/") || RADIO_OWNERS.has(name)),
      []
    );
  });

  it("keeps @dnd-kit inside the admin's one DragSort file, so it loads with the admin chunks only", () => {
    assert.deepEqual(violations((line) => line.includes("@dnd-kit"), (name) => name === "features/admin/kit/DragSort.tsx"), []);
  });

  it("lets every admin picture upload take a paste from the clipboard", () => {
    const uploads = TSX_FILES.filter((file) => file.name.startsWith("features/admin/") && file.lines.some((line) => line.includes('accept="image/"')));
    const withoutPaste = uploads.filter((file) => !file.lines.some((line) => /PasteImageButton|useImagePaste/.test(line))).map((file) => file.name);
    assert.deepEqual(withoutPaste, []);
  });

  it("asks for every admin date through DateField, so each date field has the same language and layout", () => {
    assert.deepEqual(violations((line) => line.includes('type="date"'), (name) => name === "features/admin/kit/DateField.tsx" || !name.startsWith("features/admin/")), []);
  });
});
