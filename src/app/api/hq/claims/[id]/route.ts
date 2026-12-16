import { hqClaimScope, hqTimelineEvent, hqTimelineSelect } from "@/lib/integrations/hq-claims";
import { hqJson, hqRead } from "@/lib/integrations/hq-read";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Per-claim detail for the HQ claims list. The default response is the last five timeline events.
 * `?reveal=policy` returns only the full policy number, so it never sits in the list payload.
 */
export function GET(request: Request, { params }: { params: { id: string } }) {
  return hqRead(request, async () => {
    const reveal = new URL(request.url).searchParams.get("reveal");
    if (reveal === "policy") {
      const claim = await prisma.claim.findFirst({
        where: { id: params.id, ...hqClaimScope },
        select: { policyNumber: true },
      });
      if (!claim) return hqJson({ error: "Not found" }, 404);
      return hqJson({ policyNumber: claim.policyNumber?.trim() || null });
    }
    if (reveal) return hqJson({ error: "Unsupported" }, 400);

    const claim = await prisma.claim.findFirst({
      where: { id: params.id, ...hqClaimScope },
      select: {
        id: true,
        auditEvents: { select: hqTimelineSelect, orderBy: { createdAt: "desc" }, take: 5 },
      },
    });
    if (!claim) return hqJson({ error: "Not found" }, 404);

    return hqJson({ id: claim.id, timeline: claim.auditEvents.map(hqTimelineEvent) });
  });
}
