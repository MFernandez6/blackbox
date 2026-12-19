"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";

type Props = {
  children: React.ReactNode;
  claimNumber?: string;
  eyebrow?: string;
  hint?: string;
  backHref?: string;
};

export function ClaimPrintActions({
  children,
  claimNumber,
  eyebrow = "Demand Packet",
  hint,
  backHref,
}: Props) {
  const params = useParams();
  const claimId = typeof params?.id === "string" ? params.id : "";
  const back = backHref ?? (claimId ? `/claims/${claimId}?tab=demand` : "");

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
          {back ? (
            <Button asChild size="sm" variant="outline">
              <Link href={back}>Back to File</Link>
            </Button>
          ) : null}
          <Button size="sm" variant="solid" onClick={() => window.print()}>
            Print / Save PDF
          </Button>
        </div>
      </div>
      {children}
    </div>
  );
}
