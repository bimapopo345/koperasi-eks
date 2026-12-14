import test from "node:test";
import assert from "node:assert/strict";

const loadSettlement = async () => {
  const module = await import(
    "../src/modules/invoice-projections/domain/projectionSettlement.js"
  ).catch(() => null);
  assert.ok(
    module?.paymentContributionToProjection,
    "invoice projection settlement should expose a payment contribution helper",
  );
  return module;
};

test("splits one payment across its explicit projection breakdown without double-counting", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const payment = {
    amount: 11_408_000,
    coveredProjectionIds: ["p2", "p3", "p4", "p5"],
    coveredProjectionBreakdown: [
      { projectionId: "p2", projectionIndex: 2, amount: 2_852_000 },
      { projectionId: "p3", projectionIndex: 3, amount: 2_852_000 },
      { projectionId: "p4", projectionIndex: 4, amount: 2_852_000 },
      { projectionId: "p5", projectionIndex: 5, amount: 2_852_000 },
    ],
  };

  const contributions = ["p1", "p2", "p3", "p4", "p5"].map((id, index) =>
    paymentContributionToProjection(payment, { _id: id }, index + 1),
  );

  assert.deepEqual(contributions, [0, 2_852_000, 2_852_000, 2_852_000, 2_852_000]);
  assert.equal(contributions.reduce((sum, amount) => sum + amount, 0), payment.amount);
});

test("uses projectionId when it uniquely identifies a projection", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const linkedPayment = { amount: 75, projectionId: "p1", projectionIndex: 2 };
  const legacyPayment = { amount: 30, projectionIndex: 2 };

  assert.equal(paymentContributionToProjection(linkedPayment, { _id: "p1" }, 1), 75);
  assert.equal(paymentContributionToProjection(linkedPayment, { _id: "p2" }, 2), 0);
  assert.equal(paymentContributionToProjection(legacyPayment, { _id: "p2" }, 2), 30);
});

test("does not duplicate an ambiguous legacy multi-projection payment", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const payment = { amount: 500, coveredProjectionIds: ["p1", "p2"] };

  assert.equal(paymentContributionToProjection(payment, { _id: "p1" }, 1), 0);
  assert.equal(paymentContributionToProjection(payment, { _id: "p2" }, 2), 0);
});

test("uses the installment index to disambiguate duplicate projection IDs", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const projections = Array.from({ length: 10 }, (_, index) => ({
    _id: index === 0 || index === 9 ? "duplicate-id" : `p${index + 1}`,
  }));
  const payment = {
    amount: 70,
    projectionId: "duplicate-id",
    projectionIndex: 10,
  };

  assert.equal(
    paymentContributionToProjection(payment, projections[0], 1, projections),
    0,
  );
  assert.equal(
    paymentContributionToProjection(payment, projections[9], 10, projections),
    70,
  );
});

test("keeps a uniquely identified payment attached when installment indexes shift", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const projections = [{ _id: "new-first" }, { _id: "stable-projection" }];
  const payment = {
    amount: 70,
    projectionId: "stable-projection",
    projectionIndex: 1,
  };

  assert.equal(
    paymentContributionToProjection(payment, projections[0], 1, projections),
    0,
  );
  assert.equal(
    paymentContributionToProjection(payment, projections[1], 2, projections),
    70,
  );
});

test("resolves indexed and ID-only rows independently in a mixed breakdown", async () => {
  const { paymentContributionToProjection } = await loadSettlement();
  const projections = [{ _id: "p1" }, { _id: "p2" }, { _id: "p3" }];
  const payment = {
    amount: 150,
    coveredProjectionBreakdown: [
      { projectionId: "p1", projectionIndex: 1, amount: 50 },
      { projectionId: "p3", amount: 100 },
    ],
  };

  assert.equal(
    paymentContributionToProjection(payment, projections[0], 1, projections),
    50,
  );
  assert.equal(
    paymentContributionToProjection(payment, projections[1], 2, projections),
    0,
  );
  assert.equal(
    paymentContributionToProjection(payment, projections[2], 3, projections),
    100,
  );
});

test("allocates a multi-installment payment by index when IDs are duplicated", async () => {
  const { allocateInvoicePaymentsToProjections } = await loadSettlement();
  const duplicateProjection = { _id: "duplicate-id" };
  const payment = {
    _id: "payment-duplicate-projections",
    amount: 300,
    coveredProjectionIds: ["duplicate-id", "duplicate-id"],
    coveredProjectionBreakdown: [
      { projectionId: "duplicate-id", projectionIndex: 1, amount: 100 },
      { projectionId: "duplicate-id", projectionIndex: 10, amount: 200 },
    ],
  };

  const projections = [
    duplicateProjection,
    ...Array.from({ length: 8 }, (_, index) => ({ _id: `p${index + 2}` })),
    { _id: "duplicate-id" },
  ];
  const { allocations } = allocateInvoicePaymentsToProjections(projections, [payment]);

  assert.equal(allocations.get("index:1").paidAmount, 100);
  assert.equal(allocations.get("index:10").paidAmount, 200);
});
