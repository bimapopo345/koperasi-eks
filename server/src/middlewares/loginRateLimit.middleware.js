import { getClientIpAddress } from "../utils/loginSecurityMetadata.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 30;
const MAX_TRACKED_IPS = 50_000;
const attemptsByIp = new Map();
let lastCleanupAt = 0;

function cleanupExpiredAttempts(now) {
  if (now - lastCleanupAt < 60_000 && attemptsByIp.size <= MAX_TRACKED_IPS) return;
  lastCleanupAt = now;

  for (const [ipAddress, attempt] of attemptsByIp) {
    if (now - attempt.windowStartedAt >= WINDOW_MS) attemptsByIp.delete(ipAddress);
  }

  while (attemptsByIp.size > MAX_TRACKED_IPS) {
    const oldestIp = attemptsByIp.keys().next().value;
    if (!oldestIp) break;
    attemptsByIp.delete(oldestIp);
  }
}

export function loginRateLimit(req, res, next) {
  const now = Date.now();
  cleanupExpiredAttempts(now);

  const ipAddress = getClientIpAddress(req) || "unknown";
  let attempt = attemptsByIp.get(ipAddress);
  if (!attempt || now - attempt.windowStartedAt >= WINDOW_MS) {
    attempt = { windowStartedAt: now, count: 0 };
  }

  if (attempt.count >= MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now - attempt.windowStartedAt)) / 1000));
    res.setHeader("Retry-After", String(retryAfterSeconds));
    return res.status(429).json({
      success: false,
      message: "Terlalu banyak percobaan login. Coba lagi beberapa menit.",
    });
  }

  attempt.count += 1;
  attemptsByIp.set(ipAddress, attempt);
  return next();
}
