import { loadSavingsWithdrawalMonthlyReport } from "../../services/savingsWithdrawalMonthlyReport.service.js";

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
    const { report: data } = await loadSavingsWithdrawalMonthlyReport(year, now);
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
