import { NextResponse } from "next/server";
import { mintLocalSessionFromSuite } from "@/lib/suite-local-session";
import { safeCallbackPath } from "@/lib/suite-cookie";
import {
  clearSuiteSession,
  readLiveSuiteSession,
  suiteSessionConfigured,
  touchSuiteSession,
} from "@/lib/suite-session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const callbackUrl = safeCallbackPath(url.searchParams.get("callbackUrl"), "/dashboard");
  if (!suiteSessionConfigured()) {
    return NextResponse.redirect(new URL("/login", url.origin));
  }

  const suite = readLiveSuiteSession();
  if (!suite) {
    clearSuiteSession();
    return NextResponse.redirect(new URL("/login", url.origin));
  }

  const minted = await mintLocalSessionFromSuite(suite);
  if (!minted) {
    clearSuiteSession();
    return NextResponse.redirect(new URL("/login", url.origin));
  }

  touchSuiteSession(suite);
  return NextResponse.redirect(new URL(callbackUrl, url.origin));
}
