import { LoginSecurityLog } from "../../models/loginSecurityLog.model.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDate(value, endOfDay = false) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const datePart = new Date(Date.UTC(year, month - 1, day));
  if (datePart.getUTCFullYear() !== year || datePart.getUTCMonth() !== month - 1 || datePart.getUTCDate() !== day) {
    return undefined;
  }
  const date = new Date(datePart.getTime() - (7 * 60 * 60 * 1000));
  if (Number.isNaN(date.getTime())) return undefined;
  if (endOfDay) date.setTime(date.getTime() + (24 * 60 * 60 * 1000));
  return date;
}

const listSecurityLogs = asyncHandler(async (req, res) => {
  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 25;
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
  const status = typeof req.query.status === "string" ? req.query.status : "all";
  const fromDate = parseDate(req.query.from);
  const toDateExclusive = parseDate(req.query.to, true);

  if (fromDate === undefined || toDateExclusive === undefined || !["all", "success", "failed"].includes(status)) {
    return res.status(400).json({ success: false, message: "Filter log keamanan tidak valid." });
  }
  if (fromDate && toDateExclusive && fromDate >= toDateExclusive) {
    return res.status(400).json({ success: false, message: "Tanggal mulai harus sebelum tanggal selesai." });
  }

  const match = {};
  if (status === "success") match.eventType = "login_success";
  if (status === "failed") match.eventType = "login_failed";
  if (fromDate || toDateExclusive) {
    match.createdAt = {};
    if (fromDate) match.createdAt.$gte = fromDate;
    if (toDateExclusive) match.createdAt.$lt = toDateExclusive;
  }
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    match.$or = [
      { username: expression },
      { displayName: expression },
      { ipAddress: expression },
      { deviceFingerprint: expression },
      { ipCity: expression },
      { ipRegion: expression },
      { ipCountry: expression },
    ];
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [logs, total, summaryRows, repeatedFailureRows] = await Promise.all([
    LoginSecurityLog.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    LoginSecurityLog.countDocuments(match),
    LoginSecurityLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: null,
          totalEvents: { $sum: 1 },
          successfulLogins: { $sum: { $cond: [{ $eq: ["$eventType", "login_success"] }, 1, 0] } },
          failedLogins: { $sum: { $cond: [{ $eq: ["$eventType", "login_failed"] }, 1, 0] } },
          uniqueIps: { $addToSet: "$ipAddress" },
        },
      },
      {
        $project: {
          _id: 0,
          totalEvents: 1,
          successfulLogins: 1,
          failedLogins: 1,
          uniqueIpCount: {
            $size: {
              $filter: {
                input: "$uniqueIps",
                as: "ip",
                cond: { $and: [{ $ne: ["$$ip", null] }, { $ne: ["$$ip", ""] }] },
              },
            },
          },
        },
      },
    ]),
    LoginSecurityLog.aggregate([
      { $match: { eventType: "login_failed", createdAt: { $gte: since }, ipAddress: { $nin: [null, ""] } } },
      { $group: { _id: "$ipAddress", failedAttempts: { $sum: 1 } } },
      { $match: { failedAttempts: { $gte: 5 } } },
      { $count: "repeatedFailureIps" },
    ]),
  ]);

  const summary = summaryRows[0] || {
    totalEvents: 0,
    successfulLogins: 0,
    failedLogins: 0,
    uniqueIpCount: 0,
  };
  summary.repeatedFailureIps = repeatedFailureRows[0]?.repeatedFailureIps || 0;

  return res.status(200).json({
    success: true,
    data: {
      logs,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      summary,
    },
  });
});

export { listSecurityLogs };
