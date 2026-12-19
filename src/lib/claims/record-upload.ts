import { ExtractionStatus, type DocType, type PolicyLine } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { coercePolicyLine } from "@/lib/policy-extraction";
import { logClaimAudit } from "@/lib/claims/audit";
import { revalidatePath } from "next/cache";

export async function recordClaimUpload(opts: {
  claimId: string;
  fileName: string;
  fileUrl: string;
  fileSizeBytes: number;
  mimeType: string;
  docType: DocType;
  policyLineRaw: string;
  uploaderId: string;
}): Promise<{ id: string; fileUrl: string }> {
  const extractionStatus =
    opts.docType === "POLICY" ? ExtractionStatus.PENDING : ExtractionStatus.NOT_APPLICABLE;
  const policyLine: PolicyLine | null =
    opts.docType === "POLICY" && opts.policyLineRaw
      ? coercePolicyLine(opts.policyLineRaw)
      : null;

  const doc = await prisma.document.create({
    data: {
      claimId: opts.claimId,
      fileName: opts.fileName,
      fileUrl: opts.fileUrl,
      fileSizeBytes: opts.fileSizeBytes,
      mimeType: opts.mimeType,
      docType: opts.docType,
      uploadedById: opts.uploaderId,
      extractionStatus,
      policyLine,
      isCertifiedPolicy: opts.docType === "POLICY",
    },
  });

  if (opts.docType === "POLICY") {
    await prisma.document.updateMany({
      where: {
        claimId: opts.claimId,
        isCertifiedPolicy: true,
        NOT: { id: doc.id },
      },
      data: { isCertifiedPolicy: false },
    });
  }

  await logClaimAudit({
    claimId: opts.claimId,
    actorId: opts.uploaderId,
    action: "DOCUMENT_UPLOAD",
    entityType: "Document",
    entityId: doc.id,
    summary: `Uploaded “${opts.fileName}” (${opts.docType})`,
  });

  revalidatePath(`/claims/${opts.claimId}`);
  revalidatePath(`/claims/${opts.claimId}/documents`);

  return { id: doc.id, fileUrl: `/api/documents/${doc.id}/file` };
}
