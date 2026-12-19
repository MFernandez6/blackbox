"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertCanEditClaim } from "@/lib/claims/access";
import { logClaimAudit } from "@/lib/claims/audit";
import { claudeConfigured } from "@/lib/ai/claude";
import { draftEstimatePrep } from "@/lib/ai/estimate-prep";
import { coerceEstimatePrep, type EstimatePrep } from "@/lib/claims/estimate-prep";
import { LOSS_TYPE_LABELS } from "@/lib/claims/labels";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function saveEstimatePrepAction(
  claimId: string,
  raw: unknown
): Promise<ActionResult<EstimatePrep>> {
  const gate = await assertCanEditClaim(claimId);
  if (gate.error || !gate.session) return { ok: false, error: gate.error ?? "Unauthorized." };

  const prep = coerceEstimatePrep(raw);
  const saved: EstimatePrep = { ...prep, updatedAt: new Date().toISOString() };
  await prisma.claim.update({
    where: { id: claimId },
    data: {
      estimatePrep: saved as unknown as Prisma.InputJsonValue,
      estimatePrepAt: new Date(),
    },
  });
  await logClaimAudit({
    claimId,
    actorId: gate.session.user.id,
    action: "ESTIMATE_PREP_SAVE",
    entityType: "Claim",
    entityId: claimId,
    summary: `Saved estimate worksheet with ${saved.lines.length} line items`,
  });
  revalidatePath(`/claims/${claimId}`);
  return { ok: true, data: saved };
}

export async function generateEstimatePrepAction(
  claimId: string,
  rawRooms: unknown
): Promise<ActionResult<EstimatePrep>> {
  try {
    const gate = await assertCanEditClaim(claimId);
    if (gate.error || !gate.session) return { ok: false, error: gate.error ?? "Unauthorized." };
    if (!claudeConfigured()) {
      return { ok: false, error: "Estimate drafting is not configured." };
    }

    const rooms = coerceEstimatePrep({ rooms: rawRooms, lines: [] }).rooms;
    if (!rooms.length) {
      return { ok: false, error: "Add at least one room and its dimensions before drafting lines." };
    }

    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      select: {
        lossType: true,
        dateOfLoss: true,
        county: true,
        lossDescription: true,
        originOfLoss: true,
        dwellingType: true,
        constructionType: true,
        roofCovering: true,
        moldObserved: true,
        contentsDamaged: true,
        mitigationServices: true,
        coverageAnalysis: true,
        estimatePrep: true,
        stories: true,
        yearBuilt: true,
        occupancy: true,
        homeHabitable: true,
        aleDetails: true,
        contentsItems: {
          where: { confirmed: true },
          select: { room: true, quantity: true, itemName: true },
          take: 80,
        },
        documents: {
          where: { docType: "PHOTO" },
          select: { id: true },
        },
      },
    });
    if (!claim) return { ok: false, error: "Claim not found." };

    const lines = await draftEstimatePrep({
      lossType: LOSS_TYPE_LABELS[claim.lossType],
      dateOfLoss: claim.dateOfLoss.toISOString().slice(0, 10),
      county: claim.county,
      lossDescription:
        [
          claim.lossDescription,
          claim.stories ? `${claim.stories} stories` : null,
          claim.yearBuilt ? `built ${claim.yearBuilt}` : null,
          claim.occupancy,
          claim.homeHabitable === false ? "Home not habitable" : null,
          claim.aleDetails,
        ]
          .filter(Boolean)
          .join(". ") || null,
      originOfLoss: claim.originOfLoss,
      dwellingType: claim.dwellingType,
      constructionType: claim.constructionType,
      roofCovering: claim.roofCovering,
      moldObserved: claim.moldObserved,
      contentsDamaged: claim.contentsDamaged,
      mitigationServices: claim.mitigationServices,
      coverageAnalysis: claim.coverageAnalysis,
      rooms,
      contents: claim.contentsItems,
      photoCount: claim.documents.length,
    });

    const previous = coerceEstimatePrep(claim.estimatePrep);
    const saved: EstimatePrep = {
      rooms,
      lines: lines.map((line, index) => ({
        ...line,
        id: line.id || `line-${index + 1}`,
        unitPrice: previous.lines.find((old) => old.description === line.description)?.unitPrice ?? null,
      })),
      sketches: previous.sketches,
      updatedAt: new Date().toISOString(),
    };

    await prisma.claim.update({
      where: { id: claimId },
      data: {
        estimatePrep: saved as unknown as Prisma.InputJsonValue,
        estimatePrepAt: new Date(),
      },
    });
    await logClaimAudit({
      claimId,
      actorId: gate.session.user.id,
      action: "ESTIMATE_PREP_DRAFT",
      entityType: "Claim",
      entityId: claimId,
      summary: `Drafted ${saved.lines.length} estimate line items from the file`,
    });
    revalidatePath(`/claims/${claimId}`);
    return { ok: true, data: saved };
  } catch (err) {
    const message = err instanceof Error ? err.message : "The estimate worksheet could not be drafted.";
    return { ok: false, error: message };
  }
}
