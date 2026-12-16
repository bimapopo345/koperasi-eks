import mongoose from "mongoose";

function normalizeNullable(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return value;
  const normalized = value.trim();
  return !normalized || normalized === "null" || normalized === "undefined"
    ? null
    : normalized;
}

function normalizeSplits(rawSplits) {
  if (Array.isArray(rawSplits)) return rawSplits;
  if (typeof rawSplits !== "string" || !rawSplits) return [];

  try {
    const parsed = JSON.parse(rawSplits);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function normalizeSplitRows(rawSplits) {
  return normalizeSplits(rawSplits)
    .map((item) => ({
      amount: Math.abs(parseFloat(item.amount ?? item.split_amount ?? 0)) || 0,
      categoryId: normalizeNullable(item.categoryId ?? item.category_id),
      categoryType: normalizeNullable(item.categoryType ?? item.category_type) || "account",
      description: item.description ?? item.notes ?? "",
      customerId: normalizeNullable(item.customerId ?? item.customer_id),
      invoiceNumber: normalizeNullable(item.invoiceNumber ?? item.invoice_number)
        ?.toString()
        .trim()
        .toUpperCase() || null,
    }))
    .filter((item) => item.amount > 0);
}

export function resolveSplitCustomerInvoiceLinks(splitRows, invoices) {
  const invoicesByNumber = new Map(
    (invoices || []).map((invoice) => [
      String(invoice.invoiceNumber || "").trim().toUpperCase(),
      invoice,
    ]),
  );

  const resolvedRows = [];
  for (const split of splitRows || []) {
    const invoiceNumber = split.invoiceNumber || null;
    const customerId = split.customerId ? String(split.customerId) : null;

    if (customerId && !mongoose.Types.ObjectId.isValid(customerId)) {
      return {
        error: {
          status: 400,
          message: "Customer pada split tidak valid",
        },
      };
    }

    const invoice = invoiceNumber ? invoicesByNumber.get(invoiceNumber) : null;
    if (invoiceNumber && !invoice) {
      return {
        error: {
          status: 404,
          message: `Invoice ${invoiceNumber} pada split tidak ditemukan`,
        },
      };
    }

    if (invoice && customerId && String(invoice.memberId) !== customerId) {
      return {
        error: {
          status: 400,
          message: "Customer pada split harus sesuai dengan pemilik invoice",
        },
      };
    }

    resolvedRows.push({
      ...split,
      customerId: invoice ? invoice.memberId : customerId,
      invoiceNumber,
    });
  }

  return { splits: resolvedRows, error: null };
}
