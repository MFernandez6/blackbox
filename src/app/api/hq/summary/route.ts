import { hqJson, hqRead } from "@/lib/integrations/hq-read";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return hqRead(request, async () => {
    const open = await prisma.claim.count({
      where: {
        isArchived: false,
        status: { notIn: ["SETTLED", "CLOSED", "DENIED"] },
      },
    });

    return hqJson({ open });
  });
}
