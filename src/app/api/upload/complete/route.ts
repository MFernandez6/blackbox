import { NextRequest, NextResponse } from "next/server";
import { authorizeClaimUpload } from "@/lib/claims/upload-access";
import { recordClaimUpload } from "@/lib/claims/record-upload";
import { docTypeEnum } from "@/lib/schemas/claim";
import {
  ALLOWED_UPLOAD_SUMMARY,
  detectAllowedFile,
} from "@/lib/security/file-signature";
import {
  CLAIM_DOCS_BUCKET,
  deleteStoredDocument,
  isClaimUploadPath,
  MAX_CLAIM_UPLOAD_BYTES,
  readStoredDocumentBytes,
} from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

function canonicalUrl(objectPath: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return null;
  return `${base}/storage/v1/object/public/${CLAIM_DOCS_BUCKET}/${objectPath}`;
}

export async function POST(req: NextRequest) {
  let fileUrl: string | null = null;
  try {
    const body = (await req.json().catch(() => null)) as {
      claimId?: string;
      objectPath?: string;
      fileName?: string;
      docType?: string;
      policyLine?: string;
    } | null;

    const claimId = String(body?.claimId ?? "");
    const gate = await authorizeClaimUpload(claimId);
    if ("error" in gate && gate.error) return gate.error;
    if (!("uploader" in gate) || !gate.uploader) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const objectPath = String(body?.objectPath ?? "");
    const fileName = String(body?.fileName ?? "").trim();
    if (!fileName || !isClaimUploadPath(claimId, objectPath)) {
      return NextResponse.json({ error: "Upload was not recognized." }, { status: 400 });
    }
    const docTypeParsed = docTypeEnum.safeParse(String(body?.docType ?? ""));
    if (!docTypeParsed.success) {
      return NextResponse.json(
        { error: "Select a document type before upload completes." },
        { status: 400 }
      );
    }

    fileUrl = canonicalUrl(objectPath);
    if (!fileUrl) {
      return NextResponse.json({ error: "File storage is not configured." }, { status: 500 });
    }

    const bytes = await readStoredDocumentBytes(fileUrl);
    if (bytes.length > MAX_CLAIM_UPLOAD_BYTES) {
      await deleteStoredDocument(fileUrl);
      return NextResponse.json({ error: "File exceeds 20MB limit." }, { status: 400 });
    }
    const detected = detectAllowedFile(bytes, fileName);
    if (!detected) {
      await deleteStoredDocument(fileUrl);
      return NextResponse.json(
        { error: `Unsupported file type. Allowed: ${ALLOWED_UPLOAD_SUMMARY}.` },
        { status: 415 }
      );
    }

    const saved = await recordClaimUpload({
      claimId,
      fileName,
      fileUrl,
      fileSizeBytes: bytes.length,
      mimeType: detected.mime,
      docType: docTypeParsed.data,
      policyLineRaw: String(body?.policyLine ?? "").trim(),
      uploaderId: gate.uploader.id,
    });
    return NextResponse.json(saved);
  } catch (e) {
    console.error("Upload complete failed:", e);
    if (fileUrl) await deleteStoredDocument(fileUrl).catch(() => undefined);
    return NextResponse.json(
      { error: "Upload failed. Retry, or contact an admin if it keeps happening." },
      { status: 500 }
    );
  }
}
