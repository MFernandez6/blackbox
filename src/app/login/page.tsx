import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { readLiveSuiteSession } from "@/lib/suite-session";
import LoginForm from "./login-form";

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect("/dashboard");
  if (readLiveSuiteSession()) redirect("/api/suite/continue?callbackUrl=/dashboard");
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
