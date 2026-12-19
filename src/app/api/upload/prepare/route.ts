import { NextRequest, NextResponse } from "next/server";
import { authorizeClaimUpload } from "@/lib/claims/upload-access";
import { docTypeEnum } from "@/lib/schemas/claim";
import {
  claimUploadObjectPath,
  createSignedClaimUpload,
  MAX_CLAIM_UPLOAD_BYTES,
} from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      claimId?: string;
      fileName?: string;
      fileSize?: number;
      docType?: string;
    } | null;

    const claimId = String(body?.claimId ?? "");
    const gate = await authorizeClaimUpload(claimId);
    if ("error" in gate && gate.error) return gate.error;

    const fileName = String(body?.fileName ?? "").trim();
    const fileSize = Number(body?.fileSize);
    if (!fileName) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }
    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }
    if (fileSize > MAX_CLAIM_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File exceeds 20MB limit." }, { status: 400 });
    }
    const docTypeParsed = docTypeEnum.safeParse(String(body?.docType ?? ""));
    if (!docTypeParsed.success) {
      return NextResponse.json(
        { error: "Select a document type before upload completes." },
        { status: 400 }
      );
    }

    const objectPath = claimUploadObjectPath(claimId, fileName);
    const signed = await createSignedClaimUpload(objectPath);
    if (!signed) {
      return NextResponse.json({ mode: "server" });
    }
    return NextResponse.json({
      mode: "direct",
      objectPath,
      uploadUrl: signed.uploadUrl,
    });
  } catch (e) {
    console.error("Upload prepare failed:", e);
    return NextResponse.json(
      { error: "Upload failed. Retry, or contact an admin if it keeps happening." },
      { status: 500 }
    );
  }
}
