import { Savings } from "../../models/savings.model.js";
import { SavingsWithdrawal } from "../../models/savingsWithdrawal.model.js";
import {
  buildSavingsWithdrawalMonthlyReport,
  getSavingsWithdrawalReportEndDate,
} from "../../utils/savingsWithdrawalReport.js";

const REPORT_TIME_ZONE = "Asia/Jakarta";

function monthParts(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
  };
}

function savingsMonthlyPipeline(endDate) {
  const reportDate = {
    $ifNull: ["$paymentDate", { $ifNull: ["$savingsDate", { $ifNull: ["$approvedAt", "$createdAt"] }] }],
  };
  return [
    { $match: { status: "Approved", type: { $in: ["Setoran", "Penarikan"] } } },
    { $addFields: { reportDate } },
    { $match: { reportDate: { $lt: endDate } } },
    {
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
    },
  ];
}

function closureMonthlyPipeline(endDate) {
  const reportDate = { $ifNull: ["$transferDate", "$paidAt"] };
  return [
    { $match: { status: "paid" } },
    { $addFields: { reportDate } },
    { $match: { reportDate: { $type: "date", $lt: endDate } } },
    {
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
    },
  ];
}

export async function getSavingsWithdrawalMonthlyReport(req, res) {
  const now = new Date();
  const currentYear = monthParts(now).year;
  const rawYear = String(req.query.year || currentYear).trim();
  const year = Number(rawYear);
  if (!/^\d{4}$/.test(rawYear) || !Number.isInteger(year) || year < 2000 || year > currentYear) {
    return res.status(400).json({
      success: false,
      message: `Pilih tahun antara 2000 dan ${currentYear}.`,
    });
  }

  try {
    const endDate = getSavingsWithdrawalReportEndDate(year, now);
    const [savingsMonths, closureMonths] = await Promise.all([
      Savings.aggregate(savingsMonthlyPipeline(endDate)),
      SavingsWithdrawal.aggregate(closureMonthlyPipeline(endDate)),
    ]);
    const data = buildSavingsWithdrawalMonthlyReport({
      year,
      savingsMonths,
      closureMonths,
      now,
    });
    return res.status(200).json({
      success: true,
      data,
      message: "Laporan pola penarikan simpanan berhasil dimuat.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Laporan pola penarikan simpanan gagal dimuat.",
    });
  }
}
