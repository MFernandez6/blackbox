import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { coerceEstimatePrep, roomMeasures } from "@/lib/claims/estimate-prep";
import { BlacklineSketch } from "@/components/claims/blackline-sketch";
import { formatCurrency } from "@/lib/utils";
import { ClaimPrintActions } from "@/components/claims/claim-print-actions";

export const dynamic = "force-dynamic";

export default async function EstimatePrepPrintPage({ params }: { params: { id: string } }) {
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
  const roomName = (id: string | null) => prep.rooms.find((room) => room.id === id)?.name ?? "Whole file";

  return (
    <ClaimPrintActions
      claimNumber={claim.claimNumber}
      eyebrow="Estimate Worksheet"
      hint="Prep sheet for the official Xactimate estimate. Prices entered here are the adjuster's figures."
      backHref={`/claims/${claim.id}?tab=estimate`}
    >
      <header className="border-b border-brand-white/10 pb-4">
        <p className="eyebrow">Estimate Worksheet</p>
        <h1 className="mt-2 font-serif text-2xl text-brand-gold">{claim.claimNumber}</h1>
        <p className="mt-2 text-sm text-brand-slate">
          Justified line items for Xactimate. This is not the official estimate.
        </p>
      </header>

      <section>
        <p className="eyebrow mb-3">Rooms</p>
        {prep.rooms.length === 0 ? (
          <p className="text-sm text-brand-slate">No rooms entered.</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {prep.rooms.map((room) => {
              const measures = roomMeasures(room);
              return (
                <li key={room.id}>
                  {room.name}: {room.lengthFt ?? "—"} ft by {room.widthFt ?? "—"} ft
                  {room.heightFt ? ` by ${room.heightFt} ft high` : ""}
                  {measures.floorSf ? ` · floor ${measures.floorSf} SF` : ""}
                  {measures.wallSf ? ` · walls ${measures.wallSf} SF` : ""}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {prep.sketches.length ? (
        <section>
          <p className="eyebrow mb-3">BLACKLINE sketches</p>
          <div className="space-y-4">
            {prep.sketches.map((sketch) => (
              <BlacklineSketch key={sketch.id} sketch={sketch} claimNumber={claim.claimNumber} />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <p className="eyebrow mb-3">Line items</p>
        {prep.lines.length === 0 ? (
          <p className="text-sm text-brand-slate">No line items drafted yet.</p>
        ) : (
          <div className="space-y-3">
            {prep.lines.map((line) => (
              <div key={line.id} className="border-b border-brand-white/10 pb-3">
                <p className="text-sm text-brand-white">
                  {line.description} · {line.quantity ?? "—"} {line.unit} · {roomName(line.roomId)}
                  {line.unitPrice ? ` · ${formatCurrency(line.unitPrice)}` : ""}
                </p>
                <p className="mt-1 text-sm text-brand-slate">{line.defense}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </ClaimPrintActions>
  );
}
