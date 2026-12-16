import { LoginSecurityLog } from "../models/loginSecurityLog.model.js";
import {
  getClientIpAddress,
  isPublicIpAddress,
  parseUserAgent,
  sanitizeLoginSecurityMetadata,
} from "../utils/loginSecurityMetadata.js";

const LOCATION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LOCATION_CACHE_MAX = 1000;
const MAX_LOCATION_LOOKUPS_PER_MINUTE = 20;
const locationCache = new Map();
const pendingLookups = new Map();
let lookupWindowStartedAt = Date.now();
let lookupsInCurrentWindow = 0;

function cleanText(value, maxLength) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLength);
}

function allowLocationLookup() {
  const now = Date.now();
  if (now - lookupWindowStartedAt >= 60_000) {
    lookupWindowStartedAt = now;
    lookupsInCurrentWindow = 0;
  }
  if (lookupsInCurrentWindow >= MAX_LOCATION_LOOKUPS_PER_MINUTE) return false;
  lookupsInCurrentWindow += 1;
  return true;
}

function cacheLocation(ipAddress, location) {
  if (locationCache.size >= LOCATION_CACHE_MAX) {
    const oldestKey = locationCache.keys().next().value;
    if (oldestKey) locationCache.delete(oldestKey);
  }
  locationCache.set(ipAddress, {
    location,
    expiresAt: Date.now() + LOCATION_CACHE_TTL_MS,
  });
}

async function lookupIpLocation(ipAddress) {
  const cached = locationCache.get(ipAddress);
  if (cached && cached.expiresAt > Date.now()) return cached.location;
  if (cached) locationCache.delete(ipAddress);
  if (pendingLookups.has(ipAddress)) return pendingLookups.get(ipAddress);
  if (!allowLocationLookup()) return null;

  const lookup = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);
    try {
      const response = await fetch(`https://ipapi.co/${encodeURIComponent(ipAddress)}/json/`, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "SAMIT-Koperasi-Security-Logs/1.0",
        },
      });
      if (!response.ok) return null;
      const result = await response.json();
      if (result.error || result.ip !== ipAddress) return null;

      const location = {
        ipCity: cleanText(result.city, 120),
        ipRegion: cleanText(result.region, 120),
        ipCountry: cleanText(result.country_name, 120),
        ipCountryCode: cleanText(result.country_code, 8),
        ipTimezone: cleanText(result.timezone, 80),
        ipOrganization: cleanText(result.org, 160),
        ipLatitude: Number.isFinite(Number(result.latitude)) ? Number(result.latitude) : null,
        ipLongitude: Number.isFinite(Number(result.longitude)) ? Number(result.longitude) : null,
        locationSource: "ipapi.co",
      };
      cacheLocation(ipAddress, location);
      return location;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      pendingLookups.delete(ipAddress);
    }
  })();

  pendingLookups.set(ipAddress, lookup);
  return lookup;
}

export async function recordLoginSecurityEvent({
  req,
  eventType,
  user = null,
  username = "",
  failureReason = "",
  securityMetadata = {},
}) {
  try {
    const userAgent = parseUserAgent(req?.headers?.["user-agent"] || "");
    const ipAddress = getClientIpAddress(req);
    const log = await LoginSecurityLog.create({
      eventType,
      isSuccess: eventType === "login_success" || eventType === "logout",
      userId: user?._id || user?.userId || null,
      username: cleanText(user?.username || username, 80),
      displayName: cleanText(user?.name, 120),
      role: cleanText(user?.role, 40),
      failureReason: cleanText(failureReason, 80),
      ipAddress: ipAddress || "",
      ...sanitizeLoginSecurityMetadata(securityMetadata),
      ...userAgent,
      requestPath: cleanText(req?.originalUrl?.split("?")[0] || req?.path, 180),
      requestMethod: cleanText(req?.method, 12),
    });

    if (ipAddress && isPublicIpAddress(ipAddress)) {
      void lookupIpLocation(ipAddress)
        .then((location) => {
          if (location) return LoginSecurityLog.updateOne({ _id: log._id }, { $set: location });
          return null;
        })
        .catch(() => {});
    }

    return log;
  } catch (error) {
    console.error("Login security log write failed:", error.message);
    const auditError = new Error("Login security audit is unavailable");
    auditError.statusCode = 503;
    throw auditError;
  }
}
