import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeFilter,
  groupPermissions,
  groupSelected,
  groupTitleKey,
  isSameAccount,
  permissionPrefix,
  restrictionRequest,
  restrictionValid,
  roleAssignment,
  roleCodeValid,
  roleCodeIssue,
  permissionLabel,
  roleLabel,
  roleNames,
  sameSet,
  setGroup,
  isCustomerOnly,
  staffTab,
  staffTabs,
  systemCodes,
  toggle,
  userView,
  usernameFromEmail
} from "./user-rules.ts";

describe("users view and filters", () => {
  it("opens on the users view and maps the active filter", () => {
    assert.equal(userView(undefined), "users");
    assert.equal(userView("roles"), "roles");
    assert.equal(userView("x"), "users");
    assert.equal(activeFilter("true"), true);
    assert.equal(activeFilter("false"), false);
    assert.equal(activeFilter(""), undefined);
  });

  it("prefills the username from the email and spots the signed-in account", () => {
    assert.equal(usernameFromEmail("Ahmed.Ali@Example.com"), "ahmed.ali");
    assert.equal(usernameFromEmail("plain"), "plain");
    assert.equal(isSameAccount("A@x.com", " a@X.com"), true);
    assert.equal(isSameAccount("a@x.com", "b@x.com"), false);
    assert.equal(isSameAccount("a@x.com", undefined), false);
  });

  it("names a user's roles from the roles list, labels built-in roles, falls back to the code", () => {
    const label = (role: string) => `label:${role}`;
    const roles = [{ id: "1", code: "Manager", name: "مدير" }, { id: "3", code: "Owner", name: "Owner" }];
    assert.deepEqual(roleNames({ roleIds: ["1", "2", "3"], roleCodes: ["Manager", "Seller", "Owner"] }, roles, label), ["مدير", "Seller", "label:Owner"]);
    assert.equal(roleLabel({ code: "Customer", name: "Customer" }, label), "label:Customer");
    assert.equal(roleLabel({ code: "Seller", name: "بياع" }, label), "بياع");
  });

  it("flags reserved and existing codes before confirmation without blocking custom display names", () => {
    for (const code of [" Owner ", "customer", "cAShier", "TESTER"]) {
      assert.equal(roleCodeIssue(code, []), "codeReserved");
    }
    assert.equal(roleCodeIssue(" Staff.Parts ", [{ code: "staff.parts" }]), "codeTaken");
    assert.equal(roleCodeIssue("Sales#1", []), "codeFormat");
    assert.equal(roleCodeIssue("Sales_1", []), null);
    assert.equal(roleLabel({ code: "Cashier", name: "Cashier" }, (k) => "label:" + k), "label:Cashier");
    assert.deepEqual(roleNames({roleIds: ["2"], roleCodes: ["Cashier"]}, [], (k) => "label:" + k), ["label:Cashier"]);
  });

  it("labels permission codes it knows", () => {
    const labels = { Sales: { ViewOrders: "يشوف الطلبات" } };
    assert.equal(permissionLabel("Sales.ViewOrders", labels), "يشوف الطلبات");
    assert.equal(permissionLabel("Sales.Other", labels), null);
    assert.equal(permissionLabel("Nope", labels), null);
  });

  it("toggles ids and compares selections without order", () => {
    assert.deepEqual(toggle(["a"], "b", true), ["a", "b"]);
    assert.deepEqual(toggle(["a", "b"], "a", false), ["b"]);
    assert.deepEqual(toggle(["a"], "a", true), ["a"]);
    assert.equal(sameSet(["a", "b"], ["b", "a"]), true);
    assert.equal(sameSet(["a"], ["a", "b"]), false);
  });
});

describe("staff profile tabs", () => {
  it("gives your own profile only details, purchases and notes", () => {
    assert.deepEqual(staffTabs(true), ["details", "purchases", "notes"]);
    assert.ok(staffTabs(false).length > staffTabs(true).length);
    for (const tab of staffTabs(true)) assert.ok(staffTabs(false).includes(tab));
  });

  it("falls back to details for an unknown or self-forbidden tab", () => {
    const other = staffTabs(false).find((tab) => !staffTabs(true).includes(tab));
    assert.ok(other);
    assert.equal(staffTab(other, false), other);
    assert.equal(staffTab(other, true), "details");
    assert.equal(staffTab("notes", true), "notes");
    assert.equal(staffTab("nope", false), "details");
    assert.equal(staffTab(undefined, false), "details");
  });
});

describe("permission picker", () => {
  const codes = ["System.Purge", "Sales.ViewOrders", "Zeta.Thing", "Sales.CreatePOS", "Finance.ViewReports", "Alpha.One"];

  it("groups by prefix: known groups in order, unknown after, codes sorted", () => {
    const groups = groupPermissions(codes);
    assert.deepEqual(groups.map((group) => group.prefix), ["Sales", "Finance", "System", "Alpha", "Zeta"]);
    assert.deepEqual(groups[0]?.codes, ["Sales.CreatePOS", "Sales.ViewOrders"]);
  });

  it("maps a prefix to a title key, unknown to null", () => {
    assert.equal(permissionPrefix("Sales.ViewOrders"), "Sales");
    assert.equal(permissionPrefix("NoDot"), "NoDot");
    assert.equal(groupTitleKey("Finance"), "Finance");
    assert.equal(groupTitleKey("Alpha"), null);
  });

  it("selects and clears a whole group and finds the System codes", () => {
    const sales = groupPermissions(codes)[0];
    assert.ok(sales);
    assert.equal(groupSelected(sales, ["Sales.CreatePOS"]), false);
    const all = setGroup(sales, ["System.Purge"], true);
    assert.equal(groupSelected(sales, all), true);
    assert.deepEqual(setGroup(sales, all, false), ["System.Purge"]);
    assert.deepEqual(systemCodes(all), ["System.Purge"]);
    assert.deepEqual(systemCodes(["Sales.CreatePOS"]), []);
  });

  it("accepts the role codes the API accepts", () => {
    assert.equal(roleCodeValid("Cashier-2.a_b"), true);
    assert.equal(roleCodeValid("two words"), false);
    assert.equal(roleCodeValid("فريق"), false);
    assert.equal(roleCodeValid("team١"), false);
    assert.equal(roleCodeValid("a".repeat(64)), true);
    assert.equal(roleCodeValid("a".repeat(65)), false);
    assert.equal(roleCodeValid(""), false);
  });
});

describe("restrictions", () => {
  it("needs a reason and, for a suspension, an end day", () => {
    assert.equal(restrictionValid({ type: "Ban", reason: "abuse", until: "" }), true);
    assert.equal(restrictionValid({ type: "Ban", reason: "abu", until: "" }), false);
    assert.equal(restrictionValid({ type: "Suspension", reason: "abuse", until: "" }), false);
    assert.equal(restrictionValid({ type: "Suspension", reason: "abuse", until: "2026-12-01" }), true);
  });

  it("ends a suspension at the end of the Cairo day and never ends a ban", () => {
    const suspension = restrictionRequest({ type: "Suspension", reason: " abuse ", until: "2026-12-01" });
    assert.equal(suspension.type, "Suspension");
    assert.equal(suspension.reason, "abuse");
    assert.equal(suspension.expiresAtUtc, "2026-12-01T21:59:59.999Z");
    assert.equal(restrictionRequest({ type: "Ban", reason: "abuse", until: "2026-12-01" }).expiresAtUtc, null);
  });
});

describe("customer-only accounts", () => {
  it("is a customer only when every role is Customer", () => {
    assert.equal(isCustomerOnly(["Customer"]), true);
    assert.equal(isCustomerOnly(["Customer", "Owner"]), false);
    assert.equal(isCustomerOnly([]), false);
  });
});

describe("role assignment preview", () => {
  const roles = [
    { id: "1", code: "Front", permissionCodes: ["Sales.View", "Catalog.View"] },
    { id: "2", code: "Custom", permissionCodes: ["Catalog.View", "Future.Inspect"] },
    { id: "3", code: "Owner", permissionCodes: ["Sales.View"] }
  ];
  const actor = { roles: ["Manager"], permissions: ["Sales.View", "Catalog.View", "Future.Inspect"] };

  it("counts shared codes once and keeps a permission while another role grants it", () => {
    const joined = roleAssignment(roles, ["1"], ["1", "2"], actor);
    assert.deepEqual(joined.permissions, ["Catalog.View", "Future.Inspect", "Sales.View"]);
    assert.deepEqual(joined.granted, ["Future.Inspect"]);
    assert.equal(joined.allowed, true);
    const removed = roleAssignment(roles, ["1", "2"], ["2"], actor);
    assert.deepEqual(removed.removed, ["Sales.View"]);
    assert.deepEqual(roleAssignment(roles, ["2"], [], actor).permissions, []);
  });

  it("guards both existing and requested roles, missing grants and missing role data", () => {
    const partial = { roles: [], permissions: ["Catalog.View", "Sales.View"] };
    assert.equal(roleAssignment(roles, ["2"], ["1"], partial).allowed, false);
    assert.equal(roleAssignment(roles, [], ["2"], partial).allowed, false);
    assert.equal(roleAssignment(roles, [], ["3"], actor).allowed, false);
    assert.equal(roleAssignment(roles, ["3"], [], actor).allowed, false);
    assert.equal(roleAssignment(roles, [], ["3"], { ...actor, roles: ["Owner"] }).allowed, true);
    assert.equal(roleAssignment(roles, ["missing"], [], actor).incomplete, true);
    assert.equal(roleAssignment(roles, [], [], null).allowed, false);
  });
});
