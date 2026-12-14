const asArray = (value) => (Array.isArray(value) ? value : []);

const asId = (value) => {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
};

const uniqueNumbers = (values) =>
  [...new Set(values.map(Number).filter((value) => Number.isInteger(value) && value > 0))].sort(
    (left, right) => left - right,
  );

/**
 * Render a compact human-readable list of installment numbers.
 * Consecutive installments are represented as a range so a four-installment
 * payment is shown as "Cicilan 2–5" instead of repeating the same amount.
 */
export const formatProjectionNumberList = (projectionIndexes) => {
  const indexes = uniqueNumbers(projectionIndexes);
  if (!indexes.length) return "Pembayaran gabungan";

  const parts = [];
  let rangeStart = indexes[0];
  let rangeEnd = indexes[0];

  const flushRange = () => {
    parts.push(
      rangeStart === rangeEnd
        ? String(rangeStart)
        : `${rangeStart}–${rangeEnd}`,
    );
  };

  for (let index = 1; index < indexes.length; index += 1) {
    if (indexes[index] === rangeEnd + 1) {
      rangeEnd = indexes[index];
      continue;
    }
    flushRange();
    rangeStart = indexes[index];
    rangeEnd = indexes[index];
  }
  flushRange();

  return `Cicilan ${parts.join(", ")}`;
};

/**
 * Keep the payment badge content in one place so merged and per-installment
 * realizations use the same readable label in the table.
 */
export const formatPaymentBadgeLabel = ({
  paymentDisplay,
  projectionIndex,
  projectionRowIndex,
} = {}) => {
  if (paymentDisplay?.kind === "merged-anchor" && paymentDisplay.label) {
    return String(paymentDisplay.label);
  }

  return `${projectionIndex}.${Number(projectionRowIndex || 0) + 1}`;
};

const getPaymentKey = (payment) => {
  const explicitId = asId(payment?._id);
  if (explicitId) return `id:${explicitId}`;

  const transactionId = asId(payment?.transactionId);
  if (transactionId) return `transaction:${transactionId}`;

  return [
    payment?.paymentDate || "",
    payment?.amount || "",
    asArray(payment?.coveredProjectionIds).map(asId).join(","),
    asArray(payment?.coveredProjectionBreakdown)
      .map((row) => `${asId(row?.projectionId)}:${row?.amount || ""}`)
      .join(","),
  ].join("|");
};

const getBreakdownProjectionIndex = (row, projections) => {
  const rowId = asId(row?.projectionId);
  const rowIndex = Number(row?.projectionIndex || 0);
  if (!rowId) {
    return Number.isInteger(rowIndex) && rowIndex > 0 ? rowIndex : null;
  }

  const matchingIndexes = (projections || []).flatMap((projection, offset) =>
    asId(projection?._id) === rowId ? [offset + 1] : [],
  );
  if (matchingIndexes.length === 1) return matchingIndexes[0];
  if (matchingIndexes.length > 1 && matchingIndexes.includes(rowIndex)) {
    return rowIndex;
  }
  return null;
};

const getPaymentMarkerIndexes = (payment, projections) => {
  const coveredIds = asArray(payment?.coveredProjectionIds)
    .map(asId)
    .filter(Boolean);
  const breakdown = asArray(payment?.coveredProjectionBreakdown);
  const paymentIndex = Number(payment?.projectionIndex || 0);
  const idIndexes = new Map();
  projections.forEach((projection, offset) => {
    const id = asId(projection?._id);
    if (!id) return;
    const matches = idIndexes.get(id) || [];
    matches.push(offset + 1);
    idIndexes.set(id, matches);
  });
  const indexes = [];
  const addUnambiguousId = (id) => {
    const matches = idIndexes.get(asId(id)) || [];
    if (matches.length === 1) indexes.push(matches[0]);
    else if (matches.includes(paymentIndex)) indexes.push(paymentIndex);
  };

  if (breakdown.length) {
    breakdown.forEach((row) => {
      const projectionIndex = getBreakdownProjectionIndex(row, projections);
      if (projectionIndex) indexes.push(projectionIndex);
    });
    return uniqueNumbers(indexes);
  }

  const ids = coveredIds.length
    ? coveredIds
    : payment?.projectionId
      ? [asId(payment.projectionId)]
      : [];
  if (ids.length) {
    ids.forEach(addUnambiguousId);
    return uniqueNumbers(indexes);
  }

  return Number.isInteger(paymentIndex) && paymentIndex > 0
    ? [paymentIndex]
    : [];
};

const hasMultipleProjectionMarkers = (payment) =>
  asArray(payment?.coveredProjectionIds).length > 1 ||
  asArray(payment?.coveredProjectionBreakdown).length > 1;

const getPaymentContributionAmount = (
  payment,
  projectionIndex,
  projections,
) => {
  const breakdown = asArray(payment?.coveredProjectionBreakdown);
  if (breakdown.length) {
    return breakdown
      .filter(
        (item) =>
          getBreakdownProjectionIndex(item, projections) ===
          Number(projectionIndex),
      )
      .reduce((sum, item) => sum + Number(item?.amount || 0), 0);
  }

  return Number(payment?.amount || 0);
};

/**
 * Flatten the linked payment table while preserving projection row metadata.
 * A multi-cicilan payment is emitted once as an anchor row. If its occurrences
 * are contiguous and each covered projection has one realization, the anchor
 * may use a row span; otherwise later occurrences become a placeholder cell.
 */
export const buildLinkedPaymentDisplayRows = (projections = [], options = {}) => {
  const safeProjections = asArray(projections);
  const expandedPaymentKeys =
    options?.expandedPaymentKeys instanceof Set
      ? options.expandedPaymentKeys
      : new Set(asArray(options?.expandedPaymentKeys).map(asId));
  const rows = [];

  safeProjections.forEach((projection, projectionOffset) => {
    const projectionRealizations = asArray(projection?.realizations).filter(
      Boolean,
    );
    const realizations = projectionRealizations.length
      ? projectionRealizations
      : [null];

    realizations.forEach((payment, projectionRowIndex) => {
      rows.push({
        key: `${projectionOffset + 1}:${asId(projection?._id) || "projection"}:${
          getPaymentKey(payment) || "empty"
        }:${projectionRowIndex}`,
        projection,
        projectionIndex: projectionOffset + 1,
        projectionRowIndex,
        projectionRowCount: realizations.length,
        payment,
      });
    });
  });

  const paymentGroups = new Map();
  rows.forEach((row, rowIndex) => {
    if (!row.payment) return;
    const paymentKey = getPaymentKey(row.payment);
    if (!paymentGroups.has(paymentKey)) paymentGroups.set(paymentKey, []);
    paymentGroups.get(paymentKey).push(rowIndex);
  });

  const displayByRowIndex = new Map();
  paymentGroups.forEach((occurrenceRows, paymentKey) => {
    const firstRowIndex = occurrenceRows[0];
    const firstPayment = rows[firstRowIndex]?.payment;
    const markerIndexes = getPaymentMarkerIndexes(
      firstPayment,
      safeProjections,
    );
    const occurrenceProjectionIndexes = occurrenceRows.map(
      (rowIndex) => rows[rowIndex].projectionIndex,
    );
    const coverageIndexes = markerIndexes.length
      ? markerIndexes
      : uniqueNumbers(occurrenceProjectionIndexes);
    const isMultiProjection =
      hasMultipleProjectionMarkers(firstPayment) || occurrenceRows.length > 1;

    if (!isMultiProjection) {
      occurrenceRows.forEach((rowIndex) => {
        const row = rows[rowIndex];
        displayByRowIndex.set(rowIndex, {
          kind: "regular",
          rowSpan: 1,
          actionRowSpan:
            row.projectionRowIndex === 0 ? row.projectionRowCount : 0,
          paymentKey,
        });
      });
      return;
    }

    const contiguous = occurrenceRows.every(
      (rowIndex, occurrenceOffset) =>
        rowIndex === firstRowIndex + occurrenceOffset,
    );
    const startsEachProjection = occurrenceRows.every(
      (rowIndex) => rows[rowIndex].projectionRowIndex === 0,
    );
    const canRowSpan = contiguous && startsEachProjection;
    const label = formatProjectionNumberList(coverageIndexes);

    if (expandedPaymentKeys.has(paymentKey)) {
      occurrenceRows.forEach((rowIndex, occurrenceOffset) => {
        const row = rows[rowIndex];
        displayByRowIndex.set(rowIndex, {
          kind: "expanded",
          amount: getPaymentContributionAmount(
            row.payment,
            row.projectionIndex,
            safeProjections,
          ),
          label,
          toggleAnchor: occurrenceOffset === 0,
          actionRowSpan:
            row.projectionRowIndex === 0 ? row.projectionRowCount : 0,
          paymentKey,
        });
      });
      return;
    }

    occurrenceRows.forEach((rowIndex, occurrenceOffset) => {
      const row = rows[rowIndex];
      if (occurrenceOffset === 0) {
        displayByRowIndex.set(rowIndex, {
          kind: "merged-anchor",
          rowSpan: canRowSpan ? occurrenceRows.length : 1,
          actionRowSpan:
            row.projectionRowIndex === 0
              ? canRowSpan
                ? occurrenceRows.length
                : row.projectionRowCount
              : 0,
          label,
          toggleAnchor: true,
          paymentKey,
        });
        return;
      }

      displayByRowIndex.set(
        rowIndex,
        canRowSpan
          ? { kind: "merged-rowspan", paymentKey }
          : {
              kind: "merged-placeholder",
              label,
              paymentKey,
              placeholderColSpan: row.projectionRowIndex === 0 ? 5 : 4,
            },
      );
    });
  });

  return rows.map((row, rowIndex) => ({
    ...row,
    paymentDisplay: row.payment
      ? displayByRowIndex.get(rowIndex) || {
          kind: "regular",
          rowSpan: 1,
          actionRowSpan: row.projectionRowIndex === 0 ? row.projectionRowCount : 0,
          paymentKey: getPaymentKey(row.payment),
        }
      : { kind: "empty", paymentKey: "" },
  }));
};
