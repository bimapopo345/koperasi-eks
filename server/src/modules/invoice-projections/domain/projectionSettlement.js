const EPSILON = 0.000001;

const toId = (value) => {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
};

const parseArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const money = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? Math.round((amount + Number.EPSILON) * 100) / 100
    : 0;
};

const projectionIndexesForId = (projections, id) => {
  const targetId = toId(id);
  if (!targetId) return [];
  return (projections || []).flatMap((item, index) =>
    toId(item?._id) === targetId ? [index + 1] : [],
  );
};

const breakdownRowMatchesProjection = (
  row,
  projection,
  projectionIndex,
  projections,
) => {
  const rowId = toId(row?.projectionId);
  const rowIndex = Number(row?.projectionIndex || 0);
  if (!rowId) return rowIndex === Number(projectionIndex);

  const matchingIndexes = projectionIndexesForId(projections, rowId);
  if (matchingIndexes.length === 1) {
    return matchingIndexes[0] === Number(projectionIndex) &&
      toId(projection?._id) === rowId;
  }
  if (matchingIndexes.length > 1) {
    return rowIndex === Number(projectionIndex) &&
      matchingIndexes.includes(rowIndex) &&
      toId(projection?._id) === rowId;
  }

  // Callers without the whole invoice projection list can still use the ID
  // as a fallback; production callers pass the list to detect duplicates.
  return projections.length === 0 && toId(projection?._id) === rowId;
};

export function paymentMatchesProjection(
  payment,
  projection,
  projectionIndex,
  projections = [],
) {
  if (!payment || !projection) return false;

  const breakdown = Array.isArray(payment.coveredProjectionBreakdown)
    ? payment.coveredProjectionBreakdown
    : [];
  if (breakdown.length) {
    return breakdown.some((item) =>
      breakdownRowMatchesProjection(
        item,
        projection,
        projectionIndex,
        projections,
      ),
    );
  }

  const coveredIds = parseArray(payment.coveredProjectionIds)
    .map(toId)
    .filter(Boolean);
  const projectionId = toId(projection._id);
  const paymentProjectionIndex = Number(payment.projectionIndex || 0);
  const targetIdIsDuplicated =
    projectionIndexesForId(projections, projectionId).length > 1;

  if (coveredIds.length > 0 && coveredIds.includes(projectionId)) {
    return !targetIdIsDuplicated ||
      (paymentProjectionIndex > 0 &&
        paymentProjectionIndex === Number(projectionIndex));
  }

  if (payment.projectionId) {
    if (toId(payment.projectionId) !== projectionId) return false;
    return !targetIdIsDuplicated ||
      (paymentProjectionIndex > 0 &&
        paymentProjectionIndex === Number(projectionIndex));
  }

  return paymentProjectionIndex > 0 &&
    paymentProjectionIndex === Number(projectionIndex);
}

export function paymentContributionToProjection(
  payment,
  projection,
  projectionIndex,
  projections = [],
) {
  if (
    !paymentMatchesProjection(payment, projection, projectionIndex, projections)
  ) return 0;

  const breakdown = Array.isArray(payment.coveredProjectionBreakdown)
    ? payment.coveredProjectionBreakdown
    : [];
  if (breakdown.length > 0) {
    const matchingRows = breakdown.filter((item) =>
      breakdownRowMatchesProjection(
        item,
        projection,
        projectionIndex,
        projections,
      ),
    );
    return money(
      matchingRows.reduce((sum, item) => sum + money(item?.amount), 0),
    );
  }

  const coveredIds = parseArray(payment.coveredProjectionIds)
    .map(toId)
    .filter(Boolean);
  if (coveredIds.length > 1) return 0;

  return money(payment.amount);
}

export function allocateInvoicePaymentsToProjections(projections = [], payments = []) {
  const allocations = new Map();
  const projectionEntries = projections.map((projection, index) => {
    const projectionIndex = index + 1;
    const projectionId = toId(projection?._id);
    const allocationKey = `index:${projectionIndex}`;
    const allocation = {
      projectionId,
      projectionIndex,
      paidAmount: 0,
      contributions: [],
    };
    allocations.set(allocationKey, allocation);
    return { projection, projectionIndex, allocation, allocationKey };
  });

  const unallocatedPayments = [];
  payments.forEach((payment, paymentIndex) => {
    let allocatedAmount = 0;

    projectionEntries.forEach(({ projection, projectionIndex, allocation }) => {
      const amount = paymentContributionToProjection(
        payment,
        projection,
        projectionIndex,
        projections,
      );
      if (amount <= EPSILON) return;

      allocation.paidAmount = money(allocation.paidAmount + amount);
      allocation.contributions.push({
        paymentId: toId(payment?._id) || `payment:${paymentIndex + 1}`,
        paymentDate: payment?.paymentDate || null,
        amount,
      });
      allocatedAmount = money(allocatedAmount + amount);
    });

    const unallocatedAmount = money(Math.max(money(payment?.amount) - allocatedAmount, 0));
    if (unallocatedAmount > EPSILON) {
      unallocatedPayments.push({
        paymentId: toId(payment?._id) || `payment:${paymentIndex + 1}`,
        paymentDate: payment?.paymentDate || null,
        amount: unallocatedAmount,
      });
    }
  });

  return { allocations, unallocatedPayments };
}
