import { hqContractor, hqContractorFields, hqContractorScope } from "@/lib/integrations/hq-contractors";
import { hqJson, hqRead } from "@/lib/integrations/hq-read";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request, { params }: { params: { id: string } }) {
  return hqRead(request, async () => {
    const contractor = await prisma.person.findUnique({
      where: { id: params.id, ...hqContractorScope },
      select: hqContractorFields,
    });
    if (!contractor) return hqJson({ error: "Not found" }, 404);

    return hqJson(hqContractor(contractor));
  });
}
