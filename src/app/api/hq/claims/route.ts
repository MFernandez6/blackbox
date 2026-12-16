import { hqClaim, hqClaimScope, hqClaimSelect } from "@/lib/integrations/hq-claims";
import { hqJson, hqRead } from "@/lib/integrations/hq-read";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return hqRead(request, async () => {
    const claims = await prisma.claim.findMany({
      where: hqClaimScope,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 300,
      select: hqClaimSelect,
    });

    return hqJson({ items: claims.map(hqClaim) });
  });
}
