"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { ReportLang } from "@/lib/reports/report-language";
import { STATUS_REPORT_COPY, withReportLang } from "@/lib/reports/report-language";

type Props = {
  children: React.ReactNode;
  claimNumber?: string;
  eyebrow?: string;
  hint?: string;
  backHref?: string;
  lang?: ReportLang;
  languageHrefs?: { en: string; es: string };
};

export function ClaimPrintActions({
  children,
  claimNumber,
  eyebrow = "Demand Packet",
  hint,
  backHref,
  lang = "en",
  languageHrefs,
}: Props) {
  const params = useParams();
  const claimId = typeof params?.id === "string" ? params.id : "";
  const back = backHref ?? (claimId ? `/claims/${claimId}?tab=demand` : "");
  const copy = STATUS_REPORT_COPY[lang];

  function printReport() {
    const previous = document.title;
    if (claimNumber) document.title = `${eyebrow} ${claimNumber}`;
    window.print();
    document.title = previous;
  }

  return (
    <div className="print-sheet space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-brand-white/10 pb-4">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <p className="mt-1 text-sm text-brand-slate">
            {hint ?? "Use Print → Save as PDF for a downloadable packet"}
            {claimNumber ? ` (${claimNumber})` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {languageHrefs ? (
            <>
              <Button asChild size="sm" variant={lang === "en" ? "solid" : "outline"}>
                <Link href={languageHrefs.en} prefetch={false}>
                  {copy.english}
                </Link>
              </Button>
              <Button asChild size="sm" variant={lang === "es" ? "solid" : "outline"}>
                <Link href={languageHrefs.es} prefetch={false}>
                  {copy.spanish}
                </Link>
              </Button>
            </>
          ) : null}
          {back ? (
            <Button asChild size="sm" variant="outline">
              <Link href={withReportLang(back, lang)}>{copy.back}</Link>
            </Button>
          ) : null}
          <Button size="sm" variant="solid" onClick={printReport}>
            {copy.print}
          </Button>
          <Button size="sm" variant="outline" onClick={printReport}>
            {copy.download}
          </Button>
        </div>
      </div>
      {children}
    </div>
  );
}
