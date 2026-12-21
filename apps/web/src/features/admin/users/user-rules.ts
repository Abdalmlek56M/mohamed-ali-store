/** Users and roles: URL filters, username from email, role names, permission grouping, restriction requests. Pure, so it is tested. */
import type { FilterValues } from "../kit/url-filters";
import { cairoDayEndUtc } from "../offers/offer-rules.ts";
import type { RestrictionInput, StaffRole, StaffUser } from "./users-api";

export const USER_VIEWS = ["users", "roles"] as const;
export type UserView = (typeof USER_VIEWS)[number];

export function userView(value: string | undefined): UserView {
  return USER_VIEWS.find((view) => view === value) ?? "users";
}

/** Every filter the screen keeps in the URL (`role` = the picked role or `new`). A staff member opens on their own page. */
export const USER_FILTERS = { view: "users", search: "", active: "", page: "1", role: "" };

/** An account holding only the Customer role is a customer: its customer record is the account itself. */
export function isCustomerOnly(roleCodes: readonly string[]): boolean {
  return roleCodes.length > 0 && roleCodes.every((code) => code === "Customer");
}

/** The tabs of a staff profile; the account's own profile shows only the ones that cannot lock you out. */
export const STAFF_TABS = ["details", "roles", "purchases", "notes", "restrictions"] as const;
export type StaffTab = (typeof STAFF_TABS)[number];
const SELF_TABS: readonly StaffTab[] = ["details", "purchases", "notes"];

export function staffTabs(isSelf: boolean): readonly StaffTab[] {
  return isSelf ? SELF_TABS : STAFF_TABS;
}

export function staffTab(value: string | undefined, isSelf: boolean): StaffTab {
  return staffTabs(isSelf).find((tab) => tab === value) ?? "details";
}

export type UserValues = FilterValues<typeof USER_FILTERS>;
export type UserSet = (changes: Partial<UserValues>) => void;

export const ACTIVE_FILTERS = ["", "true", "false"] as const;

/** The API's `isActive` from the filter value (anything else = all). */
export function activeFilter(value: string): boolean | undefined {
  return value === "true" ? true : value === "false" ? false : undefined;
}

/** The invite form's username: the part of the email before `@`, lower-cased. */
export function usernameFromEmail(email: string): string {
  return (email.split("@")[0] ?? "").trim().toLowerCase();
}

export function isSameAccount(email: string, other: string | null | undefined): boolean {
  return other != null && email.trim().toLowerCase() === other.trim().toLowerCase();
}

/** The built-in roles the server creates; their stored names are English, so the screen shows its own label. */
export const BUILT_IN_ROLES = ["Owner", "Customer", "Cashier", "Tester"] as const;
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];

export function builtInRole(code: string): BuiltInRole | null {
  return BUILT_IN_ROLES.find((role) => role === code) ?? null;
}

/** A role's display name: the label of a built-in role, else the name the owner gave it. */
export function roleLabel(role: Pick<StaffRole, "code" | "name">, builtIn: (role: BuiltInRole) => string): string {
  const known = builtInRole(role.code);
  return known ? builtIn(known) : role.name;
}

/** The role names of a user in their own order; a role the list does not know shows its code. */
export function roleNames(
  user: Pick<StaffUser, "roleIds" | "roleCodes">,
  roles: readonly Pick<StaffRole, "id" | "code" | "name">[],
  builtIn: (role: BuiltInRole) => string
): string[] {
  return user.roleIds.map((id, index) => {
    const role = roles.find((entry) => entry.id === id);
    const code = user.roleCodes[index] ?? id;
    return roleLabel(role ?? { code, name: code }, builtIn);
  });
}

/** A permission's readable label from the grouped messages (`Sales.ViewOrders` → labels.Sales.ViewOrders), or null when there is none. */
export function permissionLabel(code: string, labels: Readonly<Record<string, Readonly<Record<string, string>>>>): string | null {
  const [group = "", name = ""] = code.split(".");
  const names = Object.hasOwn(labels, group) ? labels[group] : undefined;
  return (names && Object.hasOwn(names, name) ? names[name] : undefined) ?? null;
}

/** Adds or removes one value from a checkbox selection. */
export function toggle(selected: readonly string[], value: string, on: boolean): string[] {
  const rest = selected.filter((entry) => entry !== value);
  return on ? [...rest, value] : rest;
}

/** The same values, whatever the order (a selection that has not changed). */
export function sameSet(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((entry) => second.includes(entry));
}

export const PERMISSION_GROUPS = [
  "Sales", "Inventory", "Finance", "Purchasing", "Catalog", "Customers", "Requests", "Storefront", "Audit", "System"
] as const;
export type PermissionGroupKey = (typeof PERMISSION_GROUPS)[number];

/** The part of a permission code before the first dot (`Sales.ViewOrders` → `Sales`). */
export function permissionPrefix(code: string): string {
  const dot = code.indexOf(".");
  return dot > 0 ? code.slice(0, dot) : code;
}

/** The translation key of a group title, or `null` for an unknown prefix (the screen shows the prefix as it is). */
export function groupTitleKey(prefix: string): PermissionGroupKey | null {
  return PERMISSION_GROUPS.find((known) => known === prefix) ?? null;
}

export interface PermissionGroup {
  prefix: string;
  codes: string[];
}

/** Codes grouped by prefix: known groups first in their fixed order, unknown ones after; codes sorted. */
export function groupPermissions(codes: readonly string[]): PermissionGroup[] {
  const groups = new Map<string, string[]>();
  for (const code of [...codes].sort()) {
    const prefix = permissionPrefix(code);
    groups.set(prefix, [...(groups.get(prefix) ?? []), code]);
  }
  const rank = (prefix: string) => {
    const index = PERMISSION_GROUPS.findIndex((known) => known === prefix);
    return index === -1 ? PERMISSION_GROUPS.length : index;
  };
  return [...groups.entries()]
    .sort(([first], [second]) => rank(first) - rank(second) || first.localeCompare(second))
    .map(([prefix, groupCodes]) => ({ prefix, codes: groupCodes }));
}

export function groupSelected(group: PermissionGroup, selected: readonly string[]): boolean {
  return group.codes.every((code) => selected.includes(code));
}

/** The selection with the whole group switched on or off. */
export function setGroup(group: PermissionGroup, selected: readonly string[], on: boolean): string[] {
  const rest = selected.filter((code) => !group.codes.includes(code));
  return on ? [...rest, ...group.codes] : rest;
}

/** The `System.*` codes in a selection (the screen warns: they open staff, backups and data reset). */
export function systemCodes(selected: readonly string[]): string[] {
  return selected.filter((code) => permissionPrefix(code) === "System");
}

export const RESTRICTION_TYPES = ["Suspension", "Ban"] as const;
export type RestrictionType = (typeof RESTRICTION_TYPES)[number];

/** The shortest reason the API accepts (restriction and reinstatement). */
export const MIN_REASON = 5;

export interface RestrictionForm {
  type: RestrictionType;
  reason: string;
  /** Cairo day the suspension ends (`YYYY-MM-DD`); a ban has none. */
  until: string;
}

export function restrictionType(value: string): RestrictionType {
  return RESTRICTION_TYPES.find((known) => known === value) ?? "Suspension";
}

export function restrictionValid(form: RestrictionForm): boolean {
  return form.reason.trim().length >= MIN_REASON && (form.type === "Ban" || form.until !== "");
}

/** A suspension ends at the end of the picked Cairo day; a ban never ends. */
export function restrictionRequest(form: RestrictionForm): RestrictionInput {
  return {
    type: form.type,
    reason: form.reason.trim(),
    expiresAtUtc: form.type === "Suspension" ? cairoDayEndUtc(form.until) : null
  };
}

export const ROLE_CODE_MAX = 64;
export const ROLE_NAME_MAX = 128;

export function roleCodeValid(code: string): boolean {
  const value = code.trim();
  return value.length <= ROLE_CODE_MAX && /^[A-Za-z0-9._-]+$/.test(value);
}

/** Mirror the create form's server constraints before requesting a confirmation code. */
export function roleCodeIssue(code: string, roles: readonly Pick<StaffRole, "code">[]) {
  if (!roleCodeValid(code)) return "codeFormat";
  const value = code.trim().toLowerCase();
  if (BUILT_IN_ROLES.some((reserved) => reserved.toLowerCase() === value)) return "codeReserved";
  return roles.some((role) => role.code.toLowerCase() === value) ? "codeTaken" : null;
}

type GrantRole = Pick<StaffRole, "id" | "code" | "permissionCodes">;

/** Preview only. The identity service re-evaluates delegation and current roles on save. */
export function roleAssignment(roles: readonly GrantRole[], before: readonly string[], after: readonly string[],
  actor: { roles: readonly string[]; permissions: readonly string[] } | null) {
  const held = new Set(actor?.permissions);
  const blocked = new Set(roles.filter(role =>
    !actor || (role.code === "Owner" && !actor.roles.includes("Owner")) ||
    role.permissionCodes.some(code => !held.has(code))
  ).map(role => role.id));
  const union = (ids: readonly string[]) => new Set(roles.filter(role => ids.includes(role.id)).flatMap(role => role.permissionCodes));
  const previous = union(before);
  const proposed = union(after);
  const known = new Set(roles.map(role => role.id));
  const incomplete = [...before, ...after].some(id => !known.has(id));
  return {
    blocked,
    incomplete,
    allowed: !!actor && !incomplete && ![...before, ...after].some(id => blocked.has(id)),
    permissions: [...proposed].sort(),
    granted: [...proposed].filter(code => !previous.has(code)).sort(),
    removed: [...previous].filter(code => !proposed.has(code)).sort()
  };
}
