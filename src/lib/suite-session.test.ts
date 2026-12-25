import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { decodeSuiteSession, encodeSuiteSession } from "@/lib/suite-session";
import { safeCallbackPath, suiteCookieDomain } from "@/lib/suite-cookie";

describe("suite session", () => {
  const previous = process.env.SUITE_SESSION_SECRET;

  beforeEach(() => {
    process.env.SUITE_SESSION_SECRET = "test-suite-secret";
  });

  afterEach(() => {
    process.env.SUITE_SESSION_SECRET = previous;
  });

  it("round-trips a live suite session", () => {
    const now = Date.now();
    const token = encodeSuiteSession({
      email: "Miguel.Fernandez@blacklinepublicadjusters.com",
      sessionVersion: 2,
      mfa: true,
      issuedAt: now,
      lastActivity: now,
    });
    expect(token).toBeTruthy();
    expect(decodeSuiteSession(token)?.email).toBe("miguel.fernandez@blacklinepublicadjusters.com");
  });

  it("rejects a tampered token and an idle session", () => {
    const now = Date.now();
    const token = encodeSuiteSession({
      email: "miguel.fernandez@blacklinepublicadjusters.com",
      sessionVersion: 1,
      mfa: true,
      issuedAt: now,
      lastActivity: now,
    }) as string;
    expect(decodeSuiteSession(`${token}x`)).toBeNull();
    const idle = encodeSuiteSession({
      email: "miguel.fernandez@blacklinepublicadjusters.com",
      sessionVersion: 1,
      mfa: true,
      issuedAt: now - 10 * 60 * 1000,
      lastActivity: now - 6 * 60 * 1000,
    });
    expect(decodeSuiteSession(idle)).toBeNull();
  });

  it("scopes the cookie to the firm domain and blocks open redirects", () => {
    expect(suiteCookieDomain("box.blacklinepublicadjusters.com")).toBe(".blacklinepublicadjusters.com");
    expect(suiteCookieDomain("localhost:3000")).toBeUndefined();
    expect(safeCallbackPath("https://evil.example", "/dashboard")).toBe("/dashboard");
    expect(safeCallbackPath("/claims/abc", "/dashboard")).toBe("/claims/abc");
  });
});
