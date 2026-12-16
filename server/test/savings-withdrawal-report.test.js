import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSavingsWithdrawalMonthlyReport,
  getSavingsWithdrawalReportEndDate,
} from "../src/utils/savingsWithdrawalReport.js";

const now = new Date("2026-12-15T09:00:00.000Z");

test("monthly savings withdrawal report combines gross redemptions, net transfers, and bank fees", () => {
  const report = buildSavingsWithdrawalMonthlyReport({
    year: 2026,
    now,
    savingsMonths: [
      { _id: { year: 2025, month: 12, type: "Setoran" }, totalAmount: 10_000_000, memberIds: ["member-old"] },
      { _id: { year: 2026, month: 1, type: "Setoran" }, totalAmount: 2_000_000, memberIds: ["member-a"] },
      { _id: { year: 2026, month: 2, type: "Penarikan" }, totalAmount: 1_000_000, count: 1, memberIds: ["member-b"] },
    ],
    closureMonths: [
      {
        _id: { year: 2026, month: 12 },
        grossAmount: 3_000_000,
        netAmount: 2_000_000,
        bankFeeAmount: 10_000,
        count: 1,
        memberIds: ["member-b"],
      },
    ],
  });

  assert.equal(report.months.length, 12);
  assert.equal(report.months[0].openingSavingsBalance, 10_000_000);
  assert.equal(report.months[0].closingSavingsBalance, 12_000_000);
  assert.equal(report.months[1].withdrawalRate, 8.33);
  assert.equal(report.months[11].grossWithdrawals, 3_000_000);
  assert.equal(report.months[11].netTransfers, 2_000_000);
  assert.equal(report.months[11].bankCashOut, 2_010_000);
  assert.equal(report.summary.totalGrossWithdrawals, 4_000_000);
  assert.equal(report.summary.totalNetTransfers, 3_000_000);
  assert.equal(report.summary.totalBankCashOut, 3_010_000);
  assert.equal(report.summary.withdrawalCount, 2);
  assert.equal(report.summary.memberCount, 1);
  assert.equal(report.summary.closingSavingsBalance, 8_000_000);
});

test("the current year report ends at the current month in Jakarta time", () => {
  assert.equal(
    getSavingsWithdrawalReportEndDate(2026, new Date("2026-12-31T18:00:00.000Z")).toISOString(),
    "2026-12-31T17:00:00.000Z",
  );
});

test("the average monthly rate includes months without withdrawals once a balance exists", () => {
  const report = buildSavingsWithdrawalMonthlyReport({
    year: 2026,
    now,
    savingsMonths: [
      { _id: { year: 2025, month: 12, type: "Setoran" }, totalAmount: 10_000_000, memberIds: ["member-a"] },
    ],
    closureMonths: [
      { _id: { year: 2026, month: 1 }, grossAmount: 1_000_000, netAmount: 950_000, count: 1, memberIds: ["member-a"] },
    ],
  });

  assert.equal(report.months[0].withdrawalRate, 10);
  assert.equal(report.months[1].withdrawalRate, 0);
  assert.equal(report.summary.averageMonthlyWithdrawalRate, 0.83);
});
