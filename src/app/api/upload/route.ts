import { NextRequest, NextResponse } from "next/server";
import { authorizeClaimUpload } from "@/lib/claims/upload-access";
import { recordClaimUpload } from "@/lib/claims/record-upload";
import { docTypeEnum } from "@/lib/schemas/claim";
import { MAX_CLAIM_UPLOAD_BYTES, storeClaimDocument } from "@/lib/storage";
import { ALLOWED_UPLOAD_SUMMARY, detectAllowedFile } from "@/lib/security/file-signature";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const claimId = String(form.get("claimId") ?? "");
    const docTypeRaw = String(form.get("docType") ?? "");
    const policyLineRaw = String(form.get("policyLine") ?? "").trim();

    const gate = await authorizeClaimUpload(claimId);
    if ("error" in gate && gate.error) return gate.error;
    if (!("uploader" in gate) || !gate.uploader) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }

    const docTypeParsed = docTypeEnum.safeParse(docTypeRaw);
    if (!docTypeParsed.success) {
      return NextResponse.json(
        { error: "Select a document type before upload completes." },
        { status: 400 }
      );
    }

    if (file.size > MAX_CLAIM_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 20MB limit." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectAllowedFile(bytes, file.name);
    if (!detected) {
      return NextResponse.json(
        { error: `Unsupported file type. Allowed: ${ALLOWED_UPLOAD_SUMMARY}.` },
        { status: 415 }
      );
    }
    const stored = await storeClaimDocument({
      claimId,
      fileName: file.name,
      bytes,
      mimeType: detected.mime,
    });

    const saved = await recordClaimUpload({
      claimId,
      fileName: file.name,
      fileUrl: stored.fileUrl,
      fileSizeBytes: bytes.length,
      mimeType: detected.mime,
      docType: docTypeParsed.data,
      policyLineRaw,
      uploaderId: gate.uploader.id,
    });

    return NextResponse.json(saved);
  } catch (e) {
    console.error("Upload failed:", e);
    return NextResponse.json(
      { error: "Upload failed. Retry, or contact an admin if it keeps happening." },
      { status: 500 }
    );
  }
}
