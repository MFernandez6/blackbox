import { hqContractor, hqContractorFields, hqContractorScope } from "@/lib/integrations/hq-contractors";
import { hqJson, hqRead } from "@/lib/integrations/hq-read";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return hqRead(request, async () => {
    const contractors = await prisma.person.findMany({
      where: hqContractorScope,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 200,
      select: hqContractorFields,
    });

    return hqJson({ items: contractors.map(hqContractor) });
  });
}
