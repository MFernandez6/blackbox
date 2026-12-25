import { encode } from "next-auth/jwt";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { SuiteSession } from "@/lib/suite-session";

function secureCookies(): boolean {
  return (
    process.env.NEXTAUTH_URL?.startsWith("https://") === true ||
    process.env.VERCEL === "1"
  );
}

export async function mintLocalSessionFromSuite(suite: SuiteSession): Promise<boolean> {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) return false;

  const adjuster = await prisma.adjuster.findUnique({
    where: { email: suite.email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
      mustChangePassword: true,
      mfaEnabledAt: true,
    },
  });
  if (!adjuster?.isActive) return false;
  if (adjuster.sessionVersion !== suite.sessionVersion) return false;
  if (adjuster.mfaEnabledAt && !suite.mfa) return false;

  const token = await encode({
    secret,
    maxAge: 8 * 60 * 60,
    token: {
      sub: adjuster.id,
      id: adjuster.id,
      email: adjuster.email,
      name: adjuster.name,
      role: adjuster.role,
      sessionVersion: adjuster.sessionVersion,
      mustChangePassword: adjuster.mustChangePassword,
      mfaEnabled: !!adjuster.mfaEnabledAt,
      revoked: false,
    },
  });

  const secure = secureCookies();
  cookies().set(secure ? "__Secure-next-auth.session-token" : "next-auth.session-token", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: 8 * 60 * 60,
  });
  return true;
}
