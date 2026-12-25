import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { suiteSessionConfigured, writeSuiteSession } from "@/lib/suite-session";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!suiteSessionConfigured()) return NextResponse.json({ ok: false, configured: false });
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const adjuster = await prisma.adjuster.findUnique({
    where: { email: session.user.email.toLowerCase() },
    select: { email: true, isActive: true, sessionVersion: true, mfaEnabledAt: true },
  });
  if (!adjuster?.isActive) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const now = Date.now();
  writeSuiteSession({
    email: adjuster.email.toLowerCase(),
    sessionVersion: adjuster.sessionVersion,
    mfa: !!adjuster.mfaEnabledAt ? session.user.mfaEnabled : true,
    issuedAt: now,
    lastActivity: now,
  });
  return NextResponse.json({ ok: true });
}
