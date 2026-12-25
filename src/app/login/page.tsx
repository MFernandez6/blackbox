import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { safeCallbackPath } from "@/lib/suite-cookie";
import { readLiveSuiteSession } from "@/lib/suite-session";
import LoginForm from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { callbackUrl?: string };
}) {
  const next = safeCallbackPath(searchParams.callbackUrl, "/dashboard");
  const session = await getSession();
  if (session) redirect(next);
  if (readLiveSuiteSession()) {
    redirect(`/api/suite/continue?callbackUrl=${encodeURIComponent(next)}`);
  }
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
