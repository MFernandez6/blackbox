"use client";

import { signOut } from "next-auth/react";

export async function establishSuiteSession() {
  try {
    await fetch("/api/suite/establish", { method: "POST" });
  } catch {
    // Local session still works if the suite cookie cannot be written.
  }
}

export async function suiteSignOut(callbackUrl: string) {
  try {
    await fetch("/api/suite/logout", { method: "POST" });
  } catch {
    // Continue with the local sign-out.
  }
  await signOut({ callbackUrl });
}

export async function touchSuiteSession() {
  try {
    await fetch("/api/suite/touch", { method: "POST" });
  } catch {
    // Idle checks will catch a dead session.
  }
}

export async function readSuiteStatus(): Promise<{ active: boolean; configured: boolean }> {
  try {
    const res = await fetch("/api/suite/status", { cache: "no-store" });
    if (!res.ok) return { active: false, configured: true };
    const body = (await res.json()) as { active?: boolean; configured?: boolean };
    return { active: Boolean(body.active), configured: body.configured !== false };
  } catch {
    return { active: false, configured: true };
  }
}
