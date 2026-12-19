import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { coerceEstimatePrep } from "@/lib/claims/estimate-prep";
import { ClaimPrintActions } from "@/components/claims/claim-print-actions";
import { BlacklineSketch } from "@/components/claims/blackline-sketch";

export const dynamic = "force-dynamic";

export default async function BlacklineSketchPrintPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const claim = await prisma.claim.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      claimNumber: true,
      assignedAdjusterId: true,
      estimatePrep: true,
    },
  });
  if (!claim) notFound();
  if (session.user.role === "ADJUSTER" && claim.assignedAdjusterId !== session.user.id) {
    redirect("/dashboard");
  }

  const prep = coerceEstimatePrep(claim.estimatePrep);

  return (
    <ClaimPrintActions
      claimNumber={claim.claimNumber}
      eyebrow="BLACKLINE Sketch"
      hint="Official BLACKLINE sketch prepared from the field drawing"
      backHref={`/claims/${claim.id}?tab=estimate`}
    >
      <header className="border-b border-brand-white/10 pb-4">
        <p className="eyebrow">BLACKLINE Sketch</p>
        <h1 className="mt-2 font-serif text-2xl text-brand-gold">{claim.claimNumber}</h1>
        <p className="mt-2 text-sm text-brand-slate">
          Prepared from the field sketch for the estimate worksheet, including marked damage areas.
          Not a survey.
        </p>
      </header>
      {prep.sketches.length === 0 ? (
        <p className="text-sm text-brand-slate">No BLACKLINE sketch has been saved on this file.</p>
      ) : (
        <div className="space-y-6">
          {prep.sketches.map((sketch) => (
            <BlacklineSketch key={sketch.id} sketch={sketch} claimNumber={claim.claimNumber} />
          ))}
        </div>
      )}
    </ClaimPrintActions>
  );
}
