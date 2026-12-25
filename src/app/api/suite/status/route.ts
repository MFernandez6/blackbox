import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clearSuiteSession, readLiveSuiteSession, suiteSessionConfigured } from "@/lib/suite-session";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!suiteSessionConfigured()) {
    return NextResponse.json({ active: false, configured: false });
  }
  const suite = readLiveSuiteSession();
  if (!suite) {
    clearSuiteSession();
    return NextResponse.json({ active: false, configured: true });
  }

  const adjuster = await prisma.adjuster.findUnique({
    where: { email: suite.email },
    select: { isActive: true, sessionVersion: true },
  });
  if (!adjuster?.isActive || adjuster.sessionVersion !== suite.sessionVersion) {
    clearSuiteSession();
    return NextResponse.json({ active: false, configured: true });
  }

  return NextResponse.json({ active: true, configured: true });
}
