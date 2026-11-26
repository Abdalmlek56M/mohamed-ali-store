import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const SRC = join(import.meta.dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const FILES = sources(SRC).map((path) => ({
  name: relative(SRC, path).replaceAll("\\", "/"),
  lines: readFileSync(path, "utf8").split(/\r?\n/)
}));

const STATUS_COMPONENTS = new Set([
  "components/ui/Badge.tsx",
  "components/ui/StatusBadge.tsx",
  "components/ui/StockDot.tsx",
  "components/ui/CountBadge.tsx",
  "components/ui/ConditionBadge.tsx"
]);

const RADIO_OWNERS = new Set([
  "components/ui/ChoiceRow.tsx",
  "components/ui/ChoiceTile.tsx",
  "components/ds/Radio.tsx",
  "features/checkout/form-parts.tsx",
  "features/product/PurchasePanel.tsx",
  "features/tracking/RatingForm.tsx"
]);

const KIT_BUTTONS = new Set(["components/ui/Button.tsx", "features/admin/kit/Button.tsx"]);

function violations(test: (line: string, name: string) => boolean, skip: (name: string) => boolean = () => false): string[] {
  return FILES.filter((file) => !skip(file.name)).flatMap((file) =>
    file.lines.flatMap((line, index) => (test(line, file.name) ? [`${file.name}:${index + 1}`] : []))
  );
}

describe("design kit rules", () => {
  it("builds every button from the kit, never from a hard-coded fill", () => {
    const hardCoded =
      /rounded-(control|sm).*(bg-blue text-on-blue|bg-orange text-on-orange|bg-carbon text-on-carbon|bg-danger text-on-danger|bg-error text-white)|(bg-blue text-on-blue|bg-orange text-on-orange|bg-carbon text-on-carbon|bg-danger text-on-danger|bg-error text-white).*rounded-(control|sm)/;
    assert.deepEqual(
      violations((line) => hardCoded.test(line), (name) => KIT_BUTTONS.has(name) || name.startsWith("features/admin/") || name.startsWith("app/[locale]/kit/")),
      []
    );
  });

  it("styles a disabled state only in the kit (no dimmed copies with disabled:opacity)", () => {
    assert.deepEqual(violations((line) => line.includes("disabled:opacity-")), []);
  });

  it("uses text-danger-text or text-error-text for red text so it stays readable in dark mode", () => {
    assert.deepEqual(violations((line) => /(?<![-\w])text-error(?![-\w])/.test(line)), []);
  });

  it("sizes h2 and h3 headings with the type scale, not ad-hoc sizes", () => {
    const adHoc = /<h[23][^>]*className="[^"]*(text-\[\d|text-(base|lg|xl|2xl|3xl|4xl)\b)/;
    assert.deepEqual(violations((line) => adHoc.test(line), (name) => name.startsWith("features/admin/") || name.startsWith("app/[locale]/kit/")), []);
  });

  it("shows every status, availability and condition through Badge, StatusBadge, StockDot or ConditionBadge", () => {
    const small = /rounded-(full|\[4px\]|sm)/;
    const shape = /px-\d(\.5)?/;
    const text = /text-(xs|\[1[01]px\])/;
    const statusColour = /bg-success|bg-danger(?![/-])|bg-error(?![/-])|bg-error\/10|bg-orange\/15|bg-orange text-on-orange|bg-carbon text-on-carbon|text-success|border-success|border-error\/40/;
    const handMade = (line: string) => small.test(line) && shape.test(line) && text.test(line) && statusColour.test(line);
    assert.deepEqual(
      violations(handMade, (name) => STATUS_COMPONENTS.has(name) || name === "features/admin/AdminSidebar.tsx" || name.startsWith("app/[locale]/kit/")),
      []
    );
  });

  it("builds every choice between options from ChoiceRow (or legacy ChoiceTile until migrated), never hand-made radios", () => {
    assert.deepEqual(
      violations((line) => line.includes('type="radio"'), (name) => name.startsWith("features/admin/") || RADIO_OWNERS.has(name)),
      []
    );
    assert.deepEqual(violations((line) => /choice-card/.test(line), (name) => name === "components/ui/ChoiceTile.tsx"), []);
  });

  it("bans rounded-full pills, glassmorphism, gradients, sparkles and legacy orange classes in Phase 0/0b components", () => {
    const counterComponents = (name: string) =>
      (name.startsWith("components/ui/") && name !== "components/ui/ChoiceTile.tsx") ||
      name.startsWith("components/layout/") ||
      name.startsWith("components/store/") ||
      name === "features/notifications/NotificationBell.tsx";
    const banned = /rounded-full|backdrop-blur|bg-gradient-|SparkleIcon|✨|\b(bg|text|border|outline)-orange\b|orange-soft|orange-text|on-orange/;
    assert.deepEqual(
      violations((line, name) => counterComponents(name) && banned.test(line)),
      []
    );
  });

  it("keeps @dnd-kit inside the admin's one DragSort file, so it loads with the admin chunks only", () => {
    assert.deepEqual(violations((line) => line.includes("@dnd-kit"), (name) => name === "features/admin/kit/DragSort.tsx"), []);
  });

  it("draws the admin's loading and failed panels with LoadingCard and ErrorPanel, never by hand", () => {
    const handMade = (line: string) => line.includes("animate-pulse rounded-card border") || line.includes('role="alert" className="flex flex-col items-start gap-3 rounded-card');
    assert.deepEqual(violations(handMade, (name) => !name.startsWith("features/admin/")), []);
  });

  it("lets every admin picture upload take a paste from the clipboard", () => {
    const uploads = FILES.filter((file) => file.name.startsWith("features/admin/") && file.lines.some((line) => line.includes('accept="image/"')));
    const withoutPaste = uploads.filter((file) => !file.lines.some((line) => /PasteImageButton|useImagePaste/.test(line))).map((file) => file.name);
    assert.deepEqual(withoutPaste, []);
  });

  it("asks for every admin date through DateField, so each date field has the same language and layout", () => {
    assert.deepEqual(violations((line) => line.includes('type="date"'), (name) => name === "features/admin/kit/DateField.tsx" || !name.startsWith("features/admin/")), []);
  });

  it("paints the case drawing only with the page tokens, never a hard-coded colour", () => {
    const css = readFileSync(join(SRC, "app", "blueprint.css"), "utf8");
    assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) ?? [], []);
  });
});
