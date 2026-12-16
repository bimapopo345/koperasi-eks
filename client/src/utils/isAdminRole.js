export const isAdminRole = (role) =>
  ["admin", "superadmin"].includes(String(role || "").toLowerCase());
