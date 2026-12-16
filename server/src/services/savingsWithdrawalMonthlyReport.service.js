import { Savings } from "../models/savings.model.js";
import { SavingsWithdrawal } from "../models/savingsWithdrawal.model.js";
import {
  buildSavingsWithdrawalMonthlyReport,
  getSavingsWithdrawalReportEndDate,
} from "../utils/savingsWithdrawalReport.js";

const REPORT_TIME_ZONE = "Asia/Jakarta";
const OPEN_WITHDRAWAL_STATUSES = ["submitted", "reviewing", "approved", "waiting_payment"];

function savingsMonthlyGroup() {
  return {
    $group: {
      _id: {
        year: { $year: { date: "$reportDate", timezone: REPORT_TIME_ZONE } },
        month: { $month: { date: "$reportDate", timezone: REPORT_TIME_ZONE } },
        type: "$type",
      },
      totalAmount: { $sum: { $abs: "$amount" } },
      count: { $sum: 1 },
      memberIds: { $addToSet: "$memberId" },
    },
  };
}

function closureMonthlyGroup() {
  return {
    $group: {
      _id: {
        year: { $year: { date: "$reportDate", timezone: REPORT_TIME_ZONE } },
        month: { $month: { date: "$reportDate", timezone: REPORT_TIME_ZONE } },
      },
      grossAmount: { $sum: "$grossAmount" },
      netAmount: { $sum: "$netAmount" },
      bankFeeAmount: { $sum: "$bankFeeAmount" },
      count: { $sum: 1 },
      memberIds: { $addToSet: "$memberId" },
      fallbackTransferDateCount: {
        $sum: { $cond: [{ $eq: [{ $ifNull: ["$transferDate", null] }, null] }, 1, 0] },
      },
    },
  };
}

function savingsAggregation(endDate) {
  const reportDate = {
    $ifNull: ["$paymentDate", { $ifNull: ["$savingsDate", { $ifNull: ["$approvedAt", "$createdAt"] }] }],
  };
  return [
    { $match: { status: "Approved", type: { $in: ["Setoran", "Penarikan"] } } },
    { $addFields: { reportDate } },
    {
      $facet: {
        totals: [{ $group: { _id: "$type", totalAmount: { $sum: "$amount" } } }],
        months: [
          { $match: { reportDate: { $lt: endDate } } },
          savingsMonthlyGroup(),
        ],
      },
    },
  ];
}

function withdrawalsAggregation(endDate) {
  return [
    { $match: { status: { $in: [...OPEN_WITHDRAWAL_STATUSES, "paid"] } } },
    { $addFields: { reportDate: { $ifNull: ["$transferDate", "$paidAt"] } } },
    {
      $facet: {
        openSummary: [
          { $match: { status: { $in: OPEN_WITHDRAWAL_STATUSES } } },
          { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$netAmount" } } },
        ],
        paidSummary: [
          { $match: { status: "paid" } },
          { $group: { _id: null, grossAmount: { $sum: "$grossAmount" } } },
        ],
        months: [
          { $match: { status: "paid", reportDate: { $type: "date", $lt: endDate } } },
          closureMonthlyGroup(),
        ],
      },
    },
  ];
}

export async function loadSavingsWithdrawalMonthlyReport(year, now = new Date()) {
  const endDate = getSavingsWithdrawalReportEndDate(year, now);
  const [savingsResult, withdrawalResult] = await Promise.all([
    Savings.aggregate(savingsAggregation(endDate)),
    SavingsWithdrawal.aggregate(withdrawalsAggregation(endDate)),
  ]);
  const savingsData = savingsResult[0] || {};
  const withdrawalData = withdrawalResult[0] || {};

  return {
    report: buildSavingsWithdrawalMonthlyReport({
      year,
      savingsMonths: savingsData.months || [],
      closureMonths: withdrawalData.months || [],
      now,
    }),
    savingsSummary: savingsData.totals || [],
    withdrawalSummary: withdrawalData.openSummary || [],
    paidClosureSummary: withdrawalData.paidSummary || [],
  };
}
