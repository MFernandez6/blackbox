import { NextResponse } from "next/server";
import { clearSuiteSession } from "@/lib/suite-session";

export const dynamic = "force-dynamic";

export async function POST() {
  clearSuiteSession();
  return NextResponse.json({ ok: true });
}
