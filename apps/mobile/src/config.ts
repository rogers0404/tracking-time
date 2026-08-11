const rawApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:3000/api/v1";

export const API_BASE_URL = validateApiBaseUrl(rawApiBaseUrl);
export const STATUS_TTL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_EMPLOYEE_ID = "emp-1";
export const DEFAULT_USER_ID = "local-user";

function validateApiBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("EXPO_PUBLIC_API_BASE_URL must be a valid URL.");
  }
  const localHosts = ["localhost", "127.0.0.1", "::1", "10.0.2.2"];
  if (url.protocol !== "https:" && !localHosts.includes(url.hostname)) {
    throw new Error("EXPO_PUBLIC_API_BASE_URL must use HTTPS outside local development.");
  }
  return url.toString().replace(/\/$/, "");
}
