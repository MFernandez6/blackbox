/** Shared staff-session cookie names. Safe to import from Edge middleware. */

export const SUITE_IDLE_MS = 5 * 60 * 1000;
export const SUITE_MAX_AGE_S = 8 * 60 * 60;
export const SUITE_COOKIE_SECURE = "__Secure-bl.suite.session";
export const SUITE_COOKIE_PLAIN = "bl.suite.session";

export function suiteCookieName(secure: boolean): string {
  return secure ? SUITE_COOKIE_SECURE : SUITE_COOKIE_PLAIN;
}

export function suiteCookiePresent(cookies: { get(name: string): { value: string } | undefined }): boolean {
  return Boolean(cookies.get(SUITE_COOKIE_SECURE)?.value || cookies.get(SUITE_COOKIE_PLAIN)?.value);
}

export function suiteCookieDomain(host: string | null | undefined): string | undefined {
  const hostname = (host ?? "").split(":")[0]?.toLowerCase() ?? "";
  if (hostname === "blacklinepublicadjusters.com" || hostname.endsWith(".blacklinepublicadjusters.com")) {
    return ".blacklinepublicadjusters.com";
  }
  return undefined;
}

export function safeCallbackPath(value: string | null | undefined, fallback: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) {
    return fallback;
  }
  return value;
}
