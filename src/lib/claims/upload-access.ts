import { NextResponse } from "next/server";
import { canEdit, getSession, resolveSessionAdjuster } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function authorizeClaimUpload(claimId: string) {
  const session = await getSession();
  if (!session?.user || !canEdit(session.user.role)) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const uploader = await resolveSessionAdjuster(session);
  if (!uploader) {
    return {
      error: NextResponse.json(
        {
          error:
            "Your session no longer matches an active adjuster. Sign out and sign back in, then retry.",
        },
        { status: 401 }
      ),
    };
  }

  if (!claimId) {
    return { error: NextResponse.json({ error: "claimId required." }, { status: 400 }) };
  }

  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    select: { id: true, assignedAdjusterId: true, isArchived: true },
  });
  if (!claim) {
    return { error: NextResponse.json({ error: "Claim not found." }, { status: 404 }) };
  }
  if (claim.isArchived) {
    return { error: NextResponse.json({ error: "Archived files are sealed." }, { status: 400 }) };
  }
  if (uploader.role === "ADJUSTER" && claim.assignedAdjusterId !== uploader.id) {
    return { error: NextResponse.json({ error: "Not assigned to this file." }, { status: 403 }) };
  }

  return { uploader };
}
