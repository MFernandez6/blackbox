import { notFound, redirect } from "next/navigation";
import { getSession, canEdit } from "@/lib/auth";
import { blackletterAppUrl } from "@/lib/integrations/blackletter";
import { loadSummaryReportPayload } from "@/lib/reports/summary-report-server";
import { SummaryReportWorkspace } from "@/components/reports/summary-report-workspace";
import { parseReportLang } from "@/lib/reports/report-language";
import { translateSummaryPayload } from "@/lib/reports/translate-summary";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SummaryReportPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { lang?: string };
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const loaded = await loadSummaryReportPayload({ id: params.id });
  if (!loaded) notFound();

  const { assignedAdjusterId, ...raw } = loaded;
  if (session.user.role === "ADJUSTER" && assignedAdjusterId !== session.user.id) {
    redirect("/dashboard");
  }

  const lang = parseReportLang(searchParams.lang);
  const translated = lang === "es" ? await translateSummaryPayload(raw) : { payload: raw, ok: true };
  const payload = translated.payload;
  const letter = blackletterAppUrl();

  return (
    <SummaryReportWorkspace
      payload={payload}
      editable={canEdit(session.user.role) && lang !== "es"}
      backHref={`/claims/${payload.claim.id}?tab=reports`}
      siblingHref={letter ? `${letter}/claims/${payload.claim.id}/summary-report` : undefined}
      siblingLabel="Open in BLACKLETTER"
      lang={lang}
      translationFailed={lang === "es" && !translated.ok}
    />
  );
}
