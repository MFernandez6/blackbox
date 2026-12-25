import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readLiveSuiteSession, suiteSessionConfigured, touchSuiteSession } from "@/lib/suite-session";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!suiteSessionConfigured()) return NextResponse.json({ ok: false, configured: false });
  const session = await getSession();
  const suite = readLiveSuiteSession();
  if (!session?.user?.email || !suite || suite.email !== session.user.email.toLowerCase()) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  touchSuiteSession(suite);
  return NextResponse.json({ ok: true });
}
