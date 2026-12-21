import { PARTNERS_ENABLED } from "./partner-feature.ts";

/** The admin areas, their sidebar groups and the permission each needs. Labels live in the `admin.nav` messages. Pure, so it is tested. */
export type AdminAreaKey =
  | "dashboard" | "pos" | "orders" | "warranties" | "returns" | "customers" | "offers" | "coupons"
  | "inventory" | "stockReview" | "stocktake" | "builds" | "purchases" | "suppliers" | "stockImport" | "categories" | "brands"
  | "partners" | "commissions" | "expenses" | "payroll" | "accounts"
  | "requests"
  | "customizer" | "banners" | "articles" | "faq" | "policies" | "customerBuilds"
  | "users" | "audit" | "system" | "settings";

const GROUP_ORDER = ["home", "sales", "customers", "stock", "purchasing", "marketing", "money", "team", "content", "system"] as const;
export type AdminGroupKey = (typeof GROUP_ORDER)[number];

export interface AdminArea {
  key: AdminAreaKey;
  href: string;
  /** Any one of these opens the area (and shows it in the sidebar). */
  anyOf: readonly string[];
}

export interface AdminGroup {
  key: AdminGroupKey;
  areas: readonly AdminArea[];
}

export const ADMIN_HOME = "/admin";
export const CASHIER_HOME = "/cashier";

const CASHIER_ROLE_NAMES = new Set(["كاشير", "cashier"]);
const MANAGER_ROLE_NAMES = new Set(["owner", "admin", "manager", "مالك", "مدير"]);

/** True when the signed-in user is in the built-in cashier role (and not an owner/manager) and should land on `/cashier`. */
export function isCashierOnly(roles: readonly string[], permissions: readonly string[]): boolean {
  if (!permissions.includes("Sales.CreatePOS")) return false;
  const normalized = roles.map((role) => role.trim().toLowerCase());
  const hasCashier = normalized.some((role) => CASHIER_ROLE_NAMES.has(role));
  const hasManager = normalized.some((role) => MANAGER_ROLE_NAMES.has(role));
  return hasCashier && !hasManager;
}

/** Keep the original landing order independent from the sidebar's task groups. */
const AREAS: readonly (AdminArea & { group: AdminGroupKey })[] = [
  { group: "home", key: "dashboard", href: ADMIN_HOME, anyOf: ["Finance.ViewReports"] },
  { group: "sales", key: "pos", href: "/admin/pos", anyOf: ["Sales.CreatePOS"] },
  { group: "sales", key: "orders", href: "/admin/orders", anyOf: ["Sales.ViewOrders"] },
  { group: "customers", key: "requests", href: "/admin/requests", anyOf: ["Requests.View"] },
  { group: "customers", key: "customers", href: "/admin/customers", anyOf: ["Customers.View"] },
  { group: "sales", key: "returns", href: "/admin/returns", anyOf: ["Sales.ViewOrders"] },
  { group: "customers", key: "warranties", href: "/admin/warranties", anyOf: ["Sales.ViewOrders"] },
  { group: "marketing", key: "offers", href: "/admin/offers", anyOf: ["System.StoreSettings"] },
  { group: "marketing", key: "coupons", href: "/admin/coupons", anyOf: ["System.StoreSettings"] },
  { group: "stock", key: "inventory", href: "/admin/inventory", anyOf: ["Inventory.View"] },
  { group: "stock", key: "stockReview", href: "/admin/stock-review", anyOf: ["Inventory.StockAdjust"] },
  { group: "stock", key: "stocktake", href: "/admin/stocktake", anyOf: ["Inventory.View"] },
  { group: "stock", key: "builds", href: "/admin/builds", anyOf: ["Catalog.ManageProducts"] },
  { group: "purchasing", key: "purchases", href: "/admin/purchases", anyOf: ["Purchasing.View"] },
  { group: "purchasing", key: "suppliers", href: "/admin/suppliers", anyOf: ["Purchasing.View"] },
  { group: "purchasing", key: "stockImport", href: "/admin/stock/import", anyOf: ["Purchasing.ReceiveGoods"] },
  { group: "stock", key: "categories", href: "/admin/categories", anyOf: ["Catalog.View"] },
  { group: "stock", key: "brands", href: "/admin/brands", anyOf: ["Catalog.View"] },
  { group: "money", key: "partners", href: "/admin/partners", anyOf: ["Finance.ViewReports"] },
  { group: "money", key: "commissions", href: "/admin/commissions", anyOf: ["Purchasing.View", "Finance.ViewReports"] },
  { group: "money", key: "expenses", href: "/admin/expenses", anyOf: ["Finance.ViewReports"] },
  { group: "team", key: "payroll", href: "/admin/payroll", anyOf: ["Finance.ViewReports"] },
  { group: "money", key: "accounts", href: "/admin/accounts", anyOf: ["Finance.ViewVaults"] },
  { group: "content", key: "customizer", href: "/admin/customizer", anyOf: ["System.StoreSettings"] },
  { group: "content", key: "banners", href: "/admin/banners", anyOf: ["System.StoreSettings"] },
  { group: "content", key: "articles", href: "/admin/articles", anyOf: ["System.StoreSettings"] },
  { group: "content", key: "faq", href: "/admin/faq", anyOf: ["System.StoreSettings"] },
  { group: "content", key: "policies", href: "/admin/policies", anyOf: ["System.StoreSettings"] },
  { group: "content", key: "customerBuilds", href: "/admin/customer-builds", anyOf: ["Catalog.ManageProducts"] },
  { group: "team", key: "users", href: "/admin/users", anyOf: ["System.ManageUsers"] },
  { group: "system", key: "audit", href: "/admin/audit", anyOf: ["System.ViewAuditLogs"] },
  { group: "system", key: "system", href: "/admin/system", anyOf: ["System.Trash", "System.ManageBackups"] },
  { group: "system", key: "settings", href: "/admin/settings", anyOf: ["System.StoreSettings"] }
];

export const ADMIN_NAV: readonly AdminGroup[] = GROUP_ORDER.map((key) => ({
  key,
  areas: AREAS.filter((area) => area.group === key)
}));

export function canOpen(area: AdminArea, permissions: readonly string[]): boolean {
  if (area.key === "partners" && !PARTNERS_ENABLED) return false;
  return area.anyOf.some((permission) => permissions.includes(permission));
}

/** The sidebar for these permissions: areas the user cannot open are hidden, and so are empty groups. */
export function visibleNav(permissions: readonly string[]): AdminGroup[] {
  return ADMIN_NAV
    .map((group) => ({ key: group.key, areas: group.areas.filter((area) => canOpen(area, permissions)) }))
    .filter((group) => group.areas.length > 0);
}

/** Staff = anyone who can open at least one admin area (a customer has no permissions). */
export function isStaff(permissions: readonly string[]): boolean {
  return visibleNav(permissions).length > 0;
}

/** The area `pathname` (without the locale) belongs to; detail pages belong to their list. `null` outside the known areas. */
export function areaFor(pathname: string): AdminArea | null {
  for (const group of ADMIN_NAV) {
    for (const area of group.areas) {
      if (area.href === ADMIN_HOME ? pathname === ADMIN_HOME : pathname === area.href || pathname.startsWith(`${area.href}/`)) return area;
    }
  }
  return null;
}

/** Where a staff member lands on `/admin` when they cannot see the dashboard: their first area. */
export function firstAreaHref(permissions: readonly string[]): string | null {
  return AREAS.find((area) => canOpen(area, permissions))?.href ?? null;
}
