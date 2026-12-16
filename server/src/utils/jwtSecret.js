export function getJwtSecret() {
  const secret = typeof process.env.JWT_SECRET === "string"
    ? process.env.JWT_SECRET.trim()
    : "";

  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }

  return secret;
}
