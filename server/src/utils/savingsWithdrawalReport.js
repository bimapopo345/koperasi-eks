const REPORT_TIME_ZONE = "Asia/Jakarta";

function amount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

function monthKey(year, month) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

function currentReportPeriod(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
  };
}

function labelForMonth(year, month) {
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function groupedSavingsRows(rows = []) {
  const map = new Map();
  for (const row of rows) {
    const year = Number(row?._id?.year);
    const month = Number(row?._id?.month);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue;
    const key = monthKey(year, month);
    const bucket = map.get(key) || {
      year,
      month,
      deposits: 0,
      legacyWithdrawals: 0,
      legacyWithdrawalCount: 0,
      memberIds: new Set(),
    };
    const total = amount(row.totalAmount);
    if (row?._id?.type === "Setoran") bucket.deposits += total;
    if (row?._id?.type === "Penarikan") {
      bucket.legacyWithdrawals += total;
      bucket.legacyWithdrawalCount += Number(row.count) || 0;
    }
    if (row?._id?.type === "Penarikan") {
      for (const memberId of row.memberIds || []) {
        if (memberId) bucket.memberIds.add(String(memberId));
      }
    }
    map.set(key, bucket);
  }
  return map;
}

function groupedClosureRows(rows = []) {
  const map = new Map();
  for (const row of rows) {
    const year = Number(row?._id?.year);
    const month = Number(row?._id?.month);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue;
    const key = monthKey(year, month);
    const bucket = map.get(key) || {
      year,
      month,
      grossWithdrawals: 0,
      netTransfers: 0,
      bankCashOut: 0,
      withdrawalCount: 0,
      fallbackTransferDateCount: 0,
      memberIds: new Set(),
    };
    bucket.grossWithdrawals += amount(row.grossAmount);
    bucket.netTransfers += amount(row.netAmount);
    bucket.bankCashOut += amount(row.netAmount) + amount(row.bankFeeAmount);
    bucket.withdrawalCount += Number(row.count) || 0;
    bucket.fallbackTransferDateCount += Number(row.fallbackTransferDateCount) || 0;
    for (const memberId of row.memberIds || []) {
      if (memberId) bucket.memberIds.add(String(memberId));
    }
    map.set(key, bucket);
  }
  return map;
}

export function getSavingsWithdrawalReportEndDate(year, now = new Date()) {
  const current = currentReportPeriod(now);
  const monthsInReport = year === current.year ? current.month : 12;
  // Mongo dates are stored as UTC instants; subtract Jakarta's UTC+7 offset
  // so the exclusive boundary lands at midnight in the reporting timezone.
  return new Date(Date.UTC(year, monthsInReport, 1) - (7 * 60 * 60 * 1000));
}

export function buildSavingsWithdrawalMonthlyReport({
  year,
  savingsMonths = [],
  closureMonths = [],
  now = new Date(),
} = {}) {
  const current = currentReportPeriod(now);
  const reportYear = Number(year);
  const monthCount = reportYear === current.year ? current.month : 12;
  const savingsByMonth = groupedSavingsRows(savingsMonths);
  const closuresByMonth = groupedClosureRows(closureMonths);
  const allKeys = new Set([...savingsByMonth.keys(), ...closuresByMonth.keys()]);

  let openingBalance = 0;
  for (const key of [...allKeys].sort()) {
    const [rowYear, rowMonth] = key.split("-").map(Number);
    if (rowYear >= reportYear) continue;
    const savings = savingsByMonth.get(key);
    const closures = closuresByMonth.get(key);
    openingBalance += (savings?.deposits || 0)
      - (savings?.legacyWithdrawals || 0)
      - (closures?.grossWithdrawals || 0);
  }

  const months = [];
  const allWithdrawalMembers = new Set();
  let totalDeposits = 0;
  let totalGrossWithdrawals = 0;
  let totalNetTransfers = 0;
  let totalBankCashOut = 0;
  let totalWithdrawalCount = 0;
  let totalFallbackTransferDateCount = 0;
  const monthlyRates = [];

  for (let month = 1; month <= monthCount; month += 1) {
    const key = monthKey(reportYear, month);
    const savings = savingsByMonth.get(key);
    const closures = closuresByMonth.get(key);
    const deposits = savings?.deposits || 0;
    const legacyWithdrawals = savings?.legacyWithdrawals || 0;
    const closureGrossWithdrawals = closures?.grossWithdrawals || 0;
    const grossWithdrawals = legacyWithdrawals + closureGrossWithdrawals;
    const netTransfers = legacyWithdrawals + (closures?.netTransfers || 0);
    const bankCashOut = legacyWithdrawals + (closures?.bankCashOut || 0);
    const withdrawalCount = (savings?.legacyWithdrawalCount || 0) + (closures?.withdrawalCount || 0);
    const members = new Set([
      ...(savings?.memberIds || []),
      ...(closures?.memberIds || []),
    ]);
    const withdrawalRate = openingBalance > 0
      ? Number(((grossWithdrawals / openingBalance) * 100).toFixed(2))
      : null;
    if (withdrawalRate !== null) monthlyRates.push(withdrawalRate);

    for (const memberId of members) allWithdrawalMembers.add(memberId);
    const closingBalance = openingBalance + deposits - grossWithdrawals;
    months.push({
      year: reportYear,
      month,
      label: labelForMonth(reportYear, month),
      openingSavingsBalance: Number(openingBalance.toFixed(2)),
      deposits: Number(deposits.toFixed(2)),
      grossWithdrawals: Number(grossWithdrawals.toFixed(2)),
      netTransfers: Number(netTransfers.toFixed(2)),
      bankCashOut: Number(bankCashOut.toFixed(2)),
      withdrawalCount,
      memberCount: members.size,
      withdrawalRate,
      closingSavingsBalance: Number(closingBalance.toFixed(2)),
      fallbackTransferDateCount: closures?.fallbackTransferDateCount || 0,
    });

    totalDeposits += deposits;
    totalGrossWithdrawals += grossWithdrawals;
    totalNetTransfers += netTransfers;
    totalBankCashOut += bankCashOut;
    totalWithdrawalCount += withdrawalCount;
    totalFallbackTransferDateCount += closures?.fallbackTransferDateCount || 0;
    openingBalance = closingBalance;
  }

  const highestRateMonth = months.reduce((highest, month) => (
    month.withdrawalRate !== null
      && (!highest || month.withdrawalRate > highest.withdrawalRate)
      ? month
      : highest
  ), null);

  return {
    year: reportYear,
    timeZone: REPORT_TIME_ZONE,
    months,
    summary: {
      openingSavingsBalance: months[0]?.openingSavingsBalance || 0,
      totalDeposits: Number(totalDeposits.toFixed(2)),
      totalGrossWithdrawals: Number(totalGrossWithdrawals.toFixed(2)),
      totalNetTransfers: Number(totalNetTransfers.toFixed(2)),
      totalBankCashOut: Number(totalBankCashOut.toFixed(2)),
      withdrawalCount: totalWithdrawalCount,
      memberCount: allWithdrawalMembers.size,
      averageMonthlyWithdrawalRate: monthlyRates.length
        ? Number((monthlyRates.reduce((sum, rate) => sum + rate, 0) / monthlyRates.length).toFixed(2))
        : null,
      highestRateMonth: highestRateMonth ? {
        month: highestRateMonth.month,
        label: highestRateMonth.label,
        rate: highestRateMonth.withdrawalRate,
      } : null,
      closingSavingsBalance: months.at(-1)?.closingSavingsBalance || 0,
      fallbackTransferDateCount: totalFallbackTransferDateCount,
    },
  };
}
