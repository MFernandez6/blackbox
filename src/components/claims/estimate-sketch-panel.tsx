"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BlacklineSketch } from "@/components/claims/blackline-sketch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorBanner } from "@/components/ui/error-banner";
import {
  coerceEstimateSketch,
  type EstimatePrep,
  type EstimateRoom,
  type EstimateSketch,
} from "@/lib/claims/estimate-prep";

async function compressSketch(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(async () => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The sketch photo could not be prepared.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error("encode failed"))), "image/jpeg", 0.86)
  );
  return blob;
}

export function EstimateSketchPanel({
  claimId,
  claimNumber,
  prep,
  editable,
  busy,
  onChange,
  onSave,
}: {
  claimId: string;
  claimNumber: string;
  prep: EstimatePrep;
  editable: boolean;
  busy: boolean;
  onChange: (next: EstimatePrep) => void;
  onSave: (next: EstimatePrep) => Promise<void>;
}) {
  const [roomId, setRoomId] = useState(prep.rooms[0]?.id ?? "");
  const [roomName, setRoomName] = useState(prep.rooms[0]?.name ?? "Bedroom");
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<EstimateSketch | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  const selected = prep.rooms.find((room) => room.id === roomId) ?? null;

  function applyRoom(room: EstimateRoom | null) {
    if (!room) return;
    setRoomId(room.id);
    setRoomName(room.name);
  }

  async function readDrawing() {
    if (!file) {
      setError("Choose a photo of the sketch.");
      return;
    }
    setError("");
    setReading(true);
    try {
      const photo = await compressSketch(file);
      const form = new FormData();
      form.set("file", new File([photo], "sketch.jpg", { type: "image/jpeg" }));
      form.set("roomName", roomName.trim() || selected?.name || "Bedroom");
      if (selected?.id) form.set("roomId", selected.id);
      if (selected?.lengthFt) form.set("lengthFt", String(selected.lengthFt));
      if (selected?.widthFt) form.set("widthFt", String(selected.widthFt));
      if (selected?.heightFt) form.set("heightFt", String(selected.heightFt));
      const res = await fetch(`/api/claims/${claimId}/sketch`, { method: "POST", body: form });
      const body = (await res.json()) as { sketch?: EstimateSketch; error?: string };
      if (!res.ok || !body.sketch) {
        setError(body.error || "The drawing could not be read.");
        return;
      }
      setDraft(coerceEstimateSketch(body.sketch) ?? body.sketch);
      toast.success("BLACKLINE sketch drawn from the field sketch");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The drawing could not be read.");
    } finally {
      setReading(false);
    }
  }

  async function keepSketch() {
    if (!draft) return;
    const rooms = prep.rooms.map((room) =>
      room.id === draft.roomId || room.name === draft.roomName
        ? {
            ...room,
            lengthFt: draft.lengthFt ?? room.lengthFt,
            widthFt: draft.widthFt ?? room.widthFt,
            heightFt: draft.heightFt ?? room.heightFt,
          }
        : room
    );
    const next: EstimatePrep = {
      ...prep,
      rooms:
        rooms.some((room) => room.id === draft.roomId || room.name === draft.roomName) || !draft.roomName
          ? rooms
          : [
              ...rooms,
              {
                id: draft.roomId || `room-${draft.id}`,
                name: draft.roomName,
                lengthFt: draft.lengthFt,
                widthFt: draft.widthFt,
                heightFt: draft.heightFt,
              },
            ],
      sketches: [draft, ...prep.sketches.filter((sketch) => sketch.id !== draft.id)],
    };
    onChange(next);
    await onSave(next);
    setDraft(null);
    setFile(null);
  }

  return (
    <section className="rounded-2xl border border-brand-gold/15 p-4 sm:p-5">
      <p className="eyebrow">BLACKLINE sketch</p>
      <h2 className="mt-2 font-serif text-2xl text-brand-white">Turn a field sketch into a BLACKLINE sketch</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-brand-slate">
        Photograph a drawing of the room, such as a bedroom. Circles, arrows, and labels such as
        ceiling staining are carried onto the BLACKLINE sketch. Dimensions come from the drawing or
        from the room already entered on this worksheet.
      </p>
      {error ? <ErrorBanner className="mt-4" message={error} onDismiss={() => setError("")} /> : null}

      {editable ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label>Room on the worksheet</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-brand-white/10 bg-transparent px-2 text-sm"
              value={roomId}
              onChange={(e) => {
                const room = prep.rooms.find((item) => item.id === e.target.value) ?? null;
                setRoomId(e.target.value);
                applyRoom(room);
              }}
            >
              <option value="">New room</option>
              {prep.rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name || "Room"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Room name</Label>
            <Input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Bedroom" />
          </div>
          <div>
            <Label>Sketch photo</Label>
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="sm:col-span-3">
            <Button size="sm" variant="solid" disabled={busy || reading} onClick={() => void readDrawing()}>
              {reading ? "Reading drawing…" : "Make BLACKLINE sketch"}
            </Button>
          </div>
        </div>
      ) : null}

      {draft ? (
        <div className="mt-5 space-y-3">
          <BlacklineSketch sketch={draft} claimNumber={claimNumber} />
          {editable ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                inputMode="decimal"
                value={draft.lengthFt ?? ""}
                onChange={(e) => setDraft({ ...draft, lengthFt: e.target.value ? Number(e.target.value) : null })}
                placeholder="Length ft"
              />
              <Input
                inputMode="decimal"
                value={draft.widthFt ?? ""}
                onChange={(e) => setDraft({ ...draft, widthFt: e.target.value ? Number(e.target.value) : null })}
                placeholder="Width ft"
              />
              <Input
                inputMode="decimal"
                value={draft.heightFt ?? ""}
                onChange={(e) => setDraft({ ...draft, heightFt: e.target.value ? Number(e.target.value) : null })}
                placeholder="Height ft"
              />
            </div>
          ) : null}
          {draft.damageMarks.length ? (
            <div className="space-y-2">
              <p className="text-sm text-brand-slate">Damage marks from the field sketch</p>
              {draft.damageMarks.map((mark, index) => (
                <Input
                  key={`${mark.label}-${index}`}
                  disabled={!editable}
                  value={mark.label}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      damageMarks: draft.damageMarks.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, label: e.target.value } : row
                      ),
                    })
                  }
                />
              ))}
            </div>
          ) : null}
          {draft.notes ? <p className="text-sm text-brand-slate">{draft.notes}</p> : null}
          {editable ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void keepSketch()}>
              Save sketch to the file
            </Button>
          ) : null}
        </div>
      ) : null}

      {prep.sketches.length ? (
        <div className="mt-5 space-y-4">
          {prep.sketches.map((sketch) => (
            <div key={sketch.id} className="space-y-2">
              <BlacklineSketch sketch={sketch} claimNumber={claimNumber} />
              <Button asChild size="sm" variant="outline">
                <Link href={`/claims/${claimId}/blackline-sketch`} target="_blank">
                  Print BLACKLINE sketches
                </Link>
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-brand-slate">No BLACKLINE sketch saved yet.</p>
      )}
    </section>
  );
}
