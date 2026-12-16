import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  normalizeSplitRows,
  resolveSplitCustomerInvoiceLinks,
} from "../src/utils/transactionSplitLinks.js";

test("split normalization keeps optional customer and invoice links", () => {
  const rows = normalizeSplitRows(JSON.stringify([
    {
      amount: "125.50",
      category_id: "category-1",
      customer_id: "member-id",
      invoice_number: " inv-26001 ",
    },
    { amount: 0, invoiceNumber: "ignored" },
  ]));

  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 125.5);
  assert.equal(rows[0].customerId, "member-id");
  assert.equal(rows[0].invoiceNumber, "INV-26001");
});

test("split invoice links infer the invoice owner and reject invalid or mismatched links", () => {
  const customerId = new mongoose.Types.ObjectId();
  const wrongCustomerId = new mongoose.Types.ObjectId();
  const invoice = { invoiceNumber: "INV-26001", memberId: customerId };

  const resolved = resolveSplitCustomerInvoiceLinks(
    [{ amount: 100, customerId: null, invoiceNumber: "INV-26001" }],
    [invoice],
  );
  assert.equal(resolved.error, null);
  assert.equal(String(resolved.splits[0].customerId), String(customerId));

  const missingInvoice = resolveSplitCustomerInvoiceLinks(
    [{ amount: 100, invoiceNumber: "INV-MISSING" }],
    [invoice],
  );
  assert.equal(missingInvoice.error.status, 404);

  const mismatchedOwner = resolveSplitCustomerInvoiceLinks(
    [{ amount: 100, customerId: wrongCustomerId, invoiceNumber: "INV-26001" }],
    [invoice],
  );
  assert.equal(mismatchedOwner.error.status, 400);

  const invalidCustomer = resolveSplitCustomerInvoiceLinks(
    [{ amount: 100, customerId: "not-an-object-id" }],
    [],
  );
  assert.equal(invalidCustomer.error.status, 400);
});
