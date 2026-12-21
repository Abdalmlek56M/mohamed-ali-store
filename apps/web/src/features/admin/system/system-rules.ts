/** System page: trash kinds, reset section rules, export datasets by permission and download file names. Pure, so it is tested. */

/** The kinds the trash holds today; a kind the server adds later still shows (its code as-is). */
export const TRASH_KINDS = ["article", "faq", "media-asset", "blacklist"] as const;

export const SYSTEM_FILTERS = { kind: "" };

export function trashKindKey(kind: string): (typeof TRASH_KINDS)[number] | null {
  return TRASH_KINDS.find((known) => known === kind) ?? null;
}

export const RESET_SECTIONS = ["orders", "stock", "finance", "content", "customers"] as const;
export type ResetSection = (typeof RESET_SECTIONS)[number];
/** The word the API itself requires in the request (its own guard); the screen sends it once the owner typed one of `RESET_WORDS`. */
export const RESET_CONFIRM = "RESET";
/** What the owner may type in the last dialog: the Arabic word or "reset" in any letter case. */
export const RESET_WORDS = ["تصفير", "reset"] as const;

export interface ResetLinks {
  orderFinance: boolean;
  stockFinance: boolean;
  customerSupplier: boolean;
}

/** The owner explicitly opts into every section. Dependencies never expand a deletion. */
export function toggleResetSection(selected: readonly ResetSection[], section: ResetSection): ResetSection[] {
  return selected.includes(section) ? selected.filter(entry => entry !== section) : [...selected, section];
}

export function resetWarnings(selected: readonly ResetSection[], links: ResetLinks) {
  const orders = selected.includes("orders");
  const stock = selected.includes("stock");
  const customers = selected.includes("customers");
  const finance = selected.includes("finance");
  const warnings: ("ordersDependencyNote" | "orderFinance" | "stockFinance" | "customerSupplier")[] = [];
  if ((customers || stock) && !orders) warnings.push("ordersDependencyNote");
  if (links.orderFinance && orders !== finance) warnings.push("orderFinance");
  if (links.stockFinance && stock !== finance) warnings.push("stockFinance");
  if (links.customerSupplier && customers && !stock) warnings.push("customerSupplier");
  return warnings;
}

/** The reset runs only for a real choice and a typed "تصفير" or "reset" (spaces around it and letter case do not matter). */
export function canReset(selected: readonly ResetSection[], typed: string): boolean {
  const word = typed.trim().toLowerCase();
  return selected.length > 0 && RESET_WORDS.some((accepted) => accepted === word);
}

export const EXPORT_DATASETS = [
  { name: "orders", permission: "Sales.ViewOrders" },
  { name: "stock-items", permission: "Inventory.View" },
  { name: "expenses", permission: "Finance.ViewReports" },
  { name: "business-report", permission: "Finance.ViewReports" },
  { name: "purchases", permission: "Purchasing.View" },
  { name: "money-movements", permission: "Finance.ViewVaults" },
  { name: "returns", permission: "Sales.ViewOrders" },
  { name: "supplier-returns", permission: "Purchasing.View" },
  { name: "audit", permission: "System.ViewAuditLogs" },
  { name: "customers", permission: "Customers.View" }
] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number]["name"];

/** The file formats the server writes. */
export const EXPORT_FORMATS = ["csv", "xlsx", "xml"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
/** What the screen offers: the server's files, plus PDF, printed in the browser from the CSV (4.10b C). */
export const EXPORT_CHOICES = ["xlsx", "pdf", "csv", "xml"] as const;
export type ExportChoice = (typeof EXPORT_CHOICES)[number];

/** The datasets this person may export. */
export function canExportBusinessReport(has: (permission: string) => boolean): boolean {
  return has("Finance.ViewReports") && has("Inventory.ViewCosts");
}

export function exportableDatasets(has: (permission: string) => boolean): ExportDataset[] {
  return EXPORT_DATASETS.filter((dataset) => (dataset.name === "business-report" ? canExportBusinessReport(has) : has(dataset.permission))).map((dataset) => dataset.name);
}

/** `mas-<dataset>-<from>-<to>.<ext>`; an empty date (the server's last-30-days default) is left out. */
export function exportFileName(dataset: ExportDataset, from: string, to: string, format: ExportFormat): string {
  return `${["mas", dataset, from, to].filter(Boolean).join("-")}.${format}`;
}

export const BACKUP_TRIGGERS = ["Scheduled", "Manual", "BeforeReset"] as const;
export const BACKUP_STATUSES = ["Succeeded", "Failed"] as const;

/** The label key of a backup trigger or status the screen knows; anything new shows as the server sent it. */
export function backupTriggerKey(trigger: string): (typeof BACKUP_TRIGGERS)[number] | null {
  return BACKUP_TRIGGERS.find((known) => known === trigger) ?? null;
}

export function backupStatusKey(status: string): (typeof BACKUP_STATUSES)[number] | null {
  return BACKUP_STATUSES.find((known) => known === status) ?? null;
}

/** Only a finished backup has a file to verify or download. */
export function backupSucceeded(run: { status: string }): boolean {
  return run.status === "Succeeded";
}

/** The backup's saved name, or a stable one when the run has none. */
export function backupFileName(fileName: string | null | undefined, id: string): string {
  return fileName || `mas-backup-${id}.zip`;
}

/** "12 MB": backup sizes in binary units. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export type GoogleState = "connected" | "needsRebuild" | "needsServer" | "off";
export type BackupState = "connected" | "oneCopy" | "off";

/** Google sign-in works only when both halves have the client id: the API (checks the token) and the web build (shows the button). */
export function googleState(api: boolean, web: boolean): GoogleState {
  if (api && web) return "connected";
  if (api) return "needsRebuild";
  return web ? "needsServer" : "off";
}

/** One backup folder is one disk: a second one (a synced off-server folder) is what makes the backup survive losing the server. */
export function backupState(destinations: number): BackupState {
  return destinations <= 0 ? "off" : destinations === 1 ? "oneCopy" : "connected";
}
