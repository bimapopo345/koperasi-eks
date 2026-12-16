import { isIP } from "node:net";

export function normalizeIpAddress(value) {
  if (typeof value !== "string") return null;
  const candidate = value.trim().replace(/^\[|\]$/g, "");
  if (!isIP(candidate)) return null;
  return candidate.startsWith("::ffff:") ? candidate.slice(7) : candidate;
}

function isLoopbackAddress(ip) {
  const normalized = normalizeIpAddress(ip);
  if (!normalized) return false;
  if (normalized === "::1") return true;
  return isIP(normalized) === 4 && Number(normalized.split(".")[0]) === 127;
}

const configuredTrustedProxyAddresses = new Set(
  String(process.env.KOPERASI_TRUSTED_PROXY_IPS || "")
    .split(",")
    .map(normalizeIpAddress)
    .filter(Boolean),
);

function ipv4Number(ip) {
  return normalizeIpAddress(ip)
    .split(".")
    .reduce((value, octet) => ((value << 8) | Number(octet)) >>> 0, 0);
}

function inIpv4Range(ip, network, prefix) {
  if (isIP(ip) !== 4) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipv4Number(ip) & mask) === (ipv4Number(network) & mask);
}

function isTrustedProxyAddress(value) {
  const ip = normalizeIpAddress(value);
  if (!ip) return false;
  if (configuredTrustedProxyAddresses.has(ip) || isLoopbackAddress(ip)) return true;

  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    return lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:");
  }

  return [
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["172.16.0.0", 12],
    ["192.168.0.0", 16],
  ].some(([network, prefix]) => inIpv4Range(ip, network, prefix));
}

export function isPublicIpAddress(value) {
  const ip = normalizeIpAddress(value);
  if (!ip) return false;
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    return !(
      lower === "::1"
      || lower.startsWith("fc")
      || lower.startsWith("fd")
      || lower.startsWith("fe80:")
      || lower.startsWith("2001:db8:")
    );
  }

  const nonPublicRanges = [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
  ];

  return !nonPublicRanges.some(([network, prefix]) => inIpv4Range(ip, network, prefix));
}

export function getClientIpAddress(req) {
  const peerAddress = normalizeIpAddress(req?.socket?.remoteAddress);

  // Honor forwarding headers only when the immediate peer is a trusted proxy
  // (loopback/private network or explicitly configured public proxy IP).
  if (peerAddress && isTrustedProxyAddress(peerAddress)) {
    const cloudflareAddress = normalizeIpAddress(req.headers?.["cf-connecting-ip"]);
    if (cloudflareAddress && !isTrustedProxyAddress(cloudflareAddress)) return cloudflareAddress;

    const forwardedAddresses = String(req.headers?.["x-forwarded-for"] || "")
      .split(",")
      .map(normalizeIpAddress)
      .filter(Boolean);
    for (let index = forwardedAddresses.length - 1; index >= 0; index -= 1) {
      if (!isTrustedProxyAddress(forwardedAddresses[index])) return forwardedAddresses[index];
    }

    const realAddress = normalizeIpAddress(req.headers?.["x-real-ip"]);
    if (realAddress && realAddress !== peerAddress && !isTrustedProxyAddress(realAddress)) return realAddress;
    const firstForwardedAddress = forwardedAddresses[0];
    if (firstForwardedAddress && firstForwardedAddress !== peerAddress) return firstForwardedAddress;

    // If a private reverse proxy did not forward the client's address, avoid
    // misreporting the proxy itself as the device IP.
    return null;
  }

  return normalizeIpAddress(req?.ip) || peerAddress;
}

export function parseUserAgent(userAgent = "") {
  const value = String(userAgent).slice(0, 700);
  let browser = "Browser tidak diketahui";
  let os = "OS tidak diketahui";
  let deviceType = "Desktop";

  const browserPatterns = [
    [/(?:Edg|Edge)\/([\d.]+)/i, "Microsoft Edge"],
    [/(?:OPR|Opera)\/([\d.]+)/i, "Opera"],
    [/(?:CriOS|Chrome)\/([\d.]+)/i, "Google Chrome"],
    [/(?:FxiOS|Firefox)\/([\d.]+)/i, "Mozilla Firefox"],
    [/Version\/([\d.]+).*Safari/i, "Safari"],
  ];
  for (const [pattern, name] of browserPatterns) {
    const match = value.match(pattern);
    if (match) {
      browser = `${name} ${match[1]}`;
      break;
    }
  }

  const osPatterns = [
    [/Windows NT 10\.0/i, "Windows 10/11"],
    [/Windows NT 6\.3/i, "Windows 8.1"],
    [/Windows NT 6\.1/i, "Windows 7"],
    [/(?:iPhone|iPad|iPod).*OS ([\d_]+)/i, "iOS"],
    [/Android ([\d.]+)/i, "Android"],
    [/(?:Mac OS X|Macintosh).*?([\d_]+(?:_[\d_]+)*)/i, "macOS"],
    [/Linux/i, "Linux"],
  ];
  for (const [pattern, name] of osPatterns) {
    const match = value.match(pattern);
    if (match) {
      os = match[1] ? `${name} ${match[1].replaceAll("_", ".")}` : name;
      break;
    }
  }

  if (/iPad|Tablet/i.test(value)) deviceType = "Tablet";
  else if (/Mobile|Android|iPhone|iPod/i.test(value)) deviceType = "Mobile";
  else if (/bot|crawler|spider/i.test(value)) deviceType = "Bot";

  return { browser, os, operatingSystem: os, deviceType, userAgent: value };
}

function boundedNumber(value, min, max, decimals = 6) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return Number(number.toFixed(decimals));
}

export function sanitizeLoginSecurityMetadata(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const fingerprint = typeof value.deviceFingerprint === "string"
    && /^[a-f0-9]{64}$/i.test(value.deviceFingerprint)
    ? value.deviceFingerprint.toLowerCase()
    : "";
  const screenResolution = typeof value.screenResolution === "string"
    && /^\d{1,5}x\d{1,5}$/.test(value.screenResolution)
    ? value.screenResolution
    : "";
  const locationStatus = ["granted", "denied", "unavailable"].includes(value.locationStatus)
    ? value.locationStatus
    : "";
  const gpsLatitude = boundedNumber(value.gpsLatitude, -90, 90);
  const gpsLongitude = boundedNumber(value.gpsLongitude, -180, 180);
  const gpsAccuracy = boundedNumber(value.gpsAccuracy, 0, 100_000, 1);
  const deviceMemory = boundedNumber(value.deviceMemory, 0, 256, 1);
  const cpuCores = boundedNumber(value.cpuCores, 0, 256, 0);

  return {
    deviceFingerprint: fingerprint,
    screenResolution,
    browserLanguage: cleanMetadataText(value.browserLanguage, 40),
    deviceTimezone: cleanMetadataText(value.deviceTimezone, 80),
    deviceMemory,
    cpuCores,
    gpsLatitude,
    gpsLongitude,
    gpsAccuracy,
    gpsProvider: gpsLatitude !== null && gpsLongitude !== null ? "browser-geolocation" : "",
    locationStatus,
  };
}

function cleanMetadataText(value, maxLength) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLength)
    : "";
}
