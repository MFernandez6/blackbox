import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditClaim } from "@/lib/claims/access";
import { storeClaimDocument } from "@/lib/storage";
import { detectAllowedFile } from "@/lib/security/file-signature";
import { claudeConfigured } from "@/lib/ai/claude";
import { readRoomSketch } from "@/lib/ai/read-sketch";
import { logClaimAudit } from "@/lib/claims/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const IMAGE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function num(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  let gate;
  try {
    gate = await assertCanEditClaim(params.id);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (gate.error || !gate.claim) {
    return NextResponse.json({ error: gate.error ?? "Claim not found." }, { status: 403 });
  }
  if (!claudeConfigured()) {
    return NextResponse.json({ error: "Sketch reading is not configured." }, { status: 503 });
  }

  const form = await req.formData();
  const roomName = String(form.get("roomName") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (roomName.length < 2) {
    return NextResponse.json({ error: "Name the room on the sketch." }, { status: 422 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a photo of the sketch." }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "Sketch photo must be 4 MB or smaller." }, { status: 413 });
  }
  const detected = detectAllowedFile(bytes, file.name || "sketch.jpg");
  if (!detected || !IMAGE.has(detected.mime)) {
    return NextResponse.json({ error: "Use a JPG, PNG, or WEBP photo of the sketch." }, { status: 415 });
  }

  let sketch;
  try {
    sketch = await readRoomSketch({
      bytes,
      mimeType: detected.mime,
      hints: {
        roomName,
        lengthFt: num(form.get("lengthFt")),
        widthFt: num(form.get("widthFt")),
        heightFt: num(form.get("heightFt")),
      },
    });
  } catch (err) {
    console.error("[sketch] read failed", err);
    const message = err instanceof Error ? err.message : "The drawing could not be read.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const stored = await storeClaimDocument({
    claimId: params.id,
    fileName: `sketch-${roomName.slice(0, 24)}.${detected.ext}`,
    bytes,
    mimeType: detected.mime,
  });
  const document = await prisma.document.create({
    data: {
      claimId: params.id,
      fileName: stored.storagePath.split("/").pop() || "sketch.jpg",
      fileUrl: stored.fileUrl,
      fileSizeBytes: bytes.byteLength,
      mimeType: detected.mime,
      docType: "PHOTO",
      uploadedById: gate.session.user.id,
    },
  });

  await logClaimAudit({
    claimId: params.id,
    actorId: gate.session.user.id,
    action: "ESTIMATE_SKETCH_READ",
    entityType: "Document",
    entityId: document.id,
    summary: `Read a field sketch for ${roomName}`,
  });

  return NextResponse.json({
    sketch: {
      ...sketch,
      id: `sketch-${document.id.slice(-8)}`,
      roomId: String(form.get("roomId") ?? "").trim() || null,
      roomName,
      sourceDocumentId: document.id,
    },
  });
}
