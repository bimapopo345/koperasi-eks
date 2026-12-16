import test from "node:test";
import assert from "node:assert/strict";
import {
  getClientIpAddress,
  isPublicIpAddress,
  normalizeIpAddress,
  parseUserAgent,
  sanitizeLoginSecurityMetadata,
} from "../src/utils/loginSecurityMetadata.js";
import { requireAdmin } from "../src/middlewares/auth.middleware.js";
import { getJwtSecret } from "../src/utils/jwtSecret.js";

test("normalizes and validates direct IP addresses", () => {
  assert.equal(normalizeIpAddress("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(normalizeIpAddress("not-an-ip"), null);
  assert.equal(isPublicIpAddress("8.8.8.8"), true);
  assert.equal(isPublicIpAddress("192.168.1.2"), false);
  assert.equal(isPublicIpAddress("127.0.0.1"), false);
});

test("ignores spoofed forwarding headers on a direct public connection", () => {
  const request = {
    socket: { remoteAddress: "8.8.8.8" },
    ip: "8.8.8.8",
    headers: {
      "x-forwarded-for": "1.1.1.1",
      "x-real-ip": "1.1.1.1",
      "cf-connecting-ip": "1.1.1.1",
    },
  };

  assert.equal(getClientIpAddress(request), "8.8.8.8");
});

test("reads forwarded client IP only from a local reverse proxy", () => {
  const request = {
    socket: { remoteAddress: "::ffff:127.0.0.1" },
    ip: "127.0.0.1",
    headers: { "x-forwarded-for": "192.0.2.4, 203.0.113.7" },
  };

  assert.equal(getClientIpAddress(request), "203.0.113.7");
});

test("prefers the client IP in the forwarded chain over a private proxy X-Real-IP", () => {
  const request = {
    socket: { remoteAddress: "10.20.0.1" },
    ip: "10.20.0.1",
    headers: {
      "x-real-ip": "10.20.0.1",
      "x-forwarded-for": "198.51.100.44, 10.20.0.1",
    },
  };

  assert.equal(getClientIpAddress(request), "198.51.100.44");
});

test("does not misreport private proxy addresses as the client when forwarding data is unavailable", () => {
  const request = {
    socket: { remoteAddress: "10.20.0.2" },
    ip: "10.20.0.2",
    headers: { "x-real-ip": "10.20.0.1" },
  };

  assert.equal(getClientIpAddress(request), null);
});

test("parses common browser/device fields from the user agent", () => {
  const metadata = parseUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
  );
  assert.equal(metadata.browser, "Google Chrome 120.0.0.0");
  assert.equal(metadata.os, "Windows 10/11");
  assert.equal(metadata.deviceType, "Desktop");
});

test("accepts a validated GPS location and device hash, rejects malformed values", () => {
  const metadata = sanitizeLoginSecurityMetadata({
    gpsLatitude: -6.2,
    gpsLongitude: 106.8,
    gpsAccuracy: 18.4,
    deviceFingerprint: "A".repeat(64),
    screenResolution: "1920x1080",
    locationStatus: "granted",
  });
  assert.equal(metadata.gpsLatitude, -6.2);
  assert.equal(metadata.gpsLongitude, 106.8);
  assert.equal(metadata.gpsProvider, "browser-geolocation");
  assert.equal(metadata.deviceFingerprint, "a".repeat(64));

  const invalid = sanitizeLoginSecurityMetadata({
    gpsLatitude: 250,
    gpsLongitude: "oops",
    deviceFingerprint: "x",
    locationStatus: "anything",
  });
  assert.equal(invalid.gpsLatitude, null);
  assert.equal(invalid.gpsLongitude, null);
  assert.equal(invalid.deviceFingerprint, "");
  assert.equal(invalid.locationStatus, "");
});

test("security log access accepts admin roles and rejects staff", () => {
  for (const role of ["admin", "superadmin"]) {
    let continued = false;
    requireAdmin({ user: { role } }, {}, () => { continued = true; });
    assert.equal(continued, true);
  }

  let responseCode;
  let continued = false;
  const response = {
    status(code) {
      responseCode = code;
      return this;
    },
    json() {},
  };
  requireAdmin({ user: { role: "staff" } }, response, () => { continued = true; });
  assert.equal(responseCode, 403);
  assert.equal(continued, false);
});

test("JWT authentication requires the configured secret instead of a built-in fallback", () => {
  const originalSecret = process.env.JWT_SECRET;
  try {
    delete process.env.JWT_SECRET;
    assert.throws(() => getJwtSecret(), /JWT_SECRET is not configured/);
    process.env.JWT_SECRET = "test-secret-only";
    assert.equal(getJwtSecret(), "test-secret-only");
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});
