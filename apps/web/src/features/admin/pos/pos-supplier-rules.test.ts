import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_POS_FORM, toSaleRequest } from "./pos-rules.ts";
import { posSupplierSearchTerm, withPosSupplier } from "./pos-supplier-rules.ts";

test("requires enough input and supports Arabic and Persian digits", () => {
  assert.equal(posSupplierSearchTerm("١٢٣"), null);
  assert.equal(posSupplierSearchTerm(" م "), null);
  assert.equal(posSupplierSearchTerm(" متجر النور "), "متجر النور");
  assert.equal(posSupplierSearchTerm("+٢٠ (١٠) ۱٢٣٤ ٥٦٧٨"), "01012345678");
  assert.equal(posSupplierSearchTerm("أ".repeat(101)), null);
});

test("switches buyer by explicit supplier ID and version and clears the previous buyer's details", () => {
  const previous = {
    ...EMPTY_POS_FORM,
    name: "Previous buyer",
    phone: "01012345678",
    email: "buyer@example.com",
    street: "Previous address",
    deliveryFee: "30"
  };
  const supplier = { id: "supplier-id", rowVersion: 5, name: "Selected supplier", phone: previous.phone };
  const selected = withPosSupplier(previous, supplier);
  assert.equal(selected.name, supplier.name);
  assert.equal(selected.phone, previous.phone);
  assert.equal(selected.email, "");
  assert.equal(selected.street, "");
  assert.equal(selected.deliveryFee, "");
  assert.equal(selected.phoneHasWhatsApp, false);
  const request = toSaleRequest([], selected, true);
  assert.equal(request.supplierId, supplier.id);
  assert.equal(request.supplierRowVersion, supplier.rowVersion);
  const cleared = withPosSupplier(selected, undefined);
  assert.equal(cleared.phone, "");
  assert.equal("supplierId" in toSaleRequest([], cleared, true), false);
});
