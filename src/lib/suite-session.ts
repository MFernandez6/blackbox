import { createHmac, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import {
  SUITE_COOKIE_PLAIN,
  SUITE_COOKIE_SECURE,
  SUITE_IDLE_MS,
  SUITE_MAX_AGE_S,
  suiteCookieDomain,
  suiteCookieName,
} from "@/lib/suite-cookie";

export type SuiteSession = {
  email: string;
  sessionVersion: number;
  mfa: boolean;
  issuedAt: number;
  lastActivity: number;
};

function suiteSecret(): string | null {
  const secret = process.env.SUITE_SESSION_SECRET?.trim();
  return secret || null;
}

export function suiteSessionConfigured(): boolean {
  return Boolean(suiteSecret());
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeSuiteSession(session: SuiteSession): string | null {
  const secret = suiteSecret();
  if (!secret) return null;
  const payload = b64url(JSON.stringify(session));
  return `${payload}.${sign(payload, secret)}`;
}

export function decodeSuiteSession(token: string | undefined | null): SuiteSession | null {
  const secret = suiteSecret();
  if (!secret || !token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = sign(payload, secret);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SuiteSession;
    if (
      typeof parsed.email !== "string" ||
      typeof parsed.sessionVersion !== "number" ||
      typeof parsed.mfa !== "boolean" ||
      typeof parsed.issuedAt !== "number" ||
      typeof parsed.lastActivity !== "number"
    ) {
      return null;
    }
    const now = Date.now();
    if (now - parsed.issuedAt > SUITE_MAX_AGE_S * 1000) return null;
    if (now - parsed.lastActivity > SUITE_IDLE_MS) return null;
    return { ...parsed, email: parsed.email.toLowerCase() };
  } catch {
    return null;
  }
}

function requestHost(): string | null {
  try {
    return headers().get("x-forwarded-host") || headers().get("host");
  } catch {
    return null;
  }
}

function secureCookies(): boolean {
  return (
    process.env.NEXTAUTH_URL?.startsWith("https://") === true ||
    process.env.VERCEL === "1"
  );
}

function cookieOptions(maxAge: number) {
  const secure = secureCookies();
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge,
    domain: suiteCookieDomain(requestHost()),
  };
}

export function readSuiteSessionCookie(): string | undefined {
  const jar = cookies();
  return jar.get(SUITE_COOKIE_SECURE)?.value || jar.get(SUITE_COOKIE_PLAIN)?.value;
}

export function readLiveSuiteSession(): SuiteSession | null {
  if (!suiteSessionConfigured()) return null;
  return decodeSuiteSession(readSuiteSessionCookie());
}

export function writeSuiteSession(session: SuiteSession) {
  const token = encodeSuiteSession(session);
  if (!token) return;
  const secure = secureCookies();
  cookies().set(suiteCookieName(secure), token, cookieOptions(SUITE_MAX_AGE_S));
  const other = suiteCookieName(!secure);
  cookies().set(other, "", { ...cookieOptions(0), maxAge: 0 });
}

export function clearSuiteSession() {
  const base = cookieOptions(0);
  cookies().set(SUITE_COOKIE_SECURE, "", { ...base, maxAge: 0, secure: true });
  cookies().set(SUITE_COOKIE_PLAIN, "", { ...base, maxAge: 0, secure: false });
}

export function touchSuiteSession(current: SuiteSession): SuiteSession {
  const next = { ...current, lastActivity: Date.now() };
  writeSuiteSession(next);
  return next;
}
