"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  generateEstimatePrepAction,
  saveEstimatePrepAction,
} from "@/lib/actions/estimate-prep";
import {
  emptyEstimatePrep,
  roomMeasures,
  type EstimateLine,
  type EstimatePrep,
  type EstimateRoom,
} from "@/lib/claims/estimate-prep";
import type { ClaimWorkspaceProps } from "@/components/claims/claim-detail-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorBanner } from "@/components/ui/error-banner";
import { EstimateSketchPanel } from "@/components/claims/estimate-sketch-panel";

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function EstimateTab({ claim, editable }: ClaimWorkspaceProps) {
  const router = useRouter();
  const [prep, setPrep] = useState<EstimatePrep>(() => {
    const current = claim.estimatePrep ?? emptyEstimatePrep();
    return { ...emptyEstimatePrep(), ...current, sketches: current.sketches ?? [] };
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (prep.rooms.length) return;
    let cancelled = false;
    void fetch(`/api/claims/${claim.id}/contents`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { items?: Array<{ room?: string }> } | null) => {
        if (cancelled || !body?.items?.length) return;
        const names = Array.from(
          new Set(body.items.map((item) => item.room?.trim()).filter((room): room is string => Boolean(room)))
        );
        if (!names.length) return;
        setPrep((cur) =>
          cur.rooms.length
            ? cur
            : {
                ...cur,
                rooms: names.map((name) => ({
                  id: newId("room"),
                  name,
                  lengthFt: null,
                  widthFt: null,
                  heightFt: null,
                })),
              }
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [claim.id, prep.rooms.length]);

  function updateRoom(id: string, patch: Partial<EstimateRoom>) {
    setPrep((cur) => ({
      ...cur,
      rooms: cur.rooms.map((room) => (room.id === id ? { ...room, ...patch } : room)),
    }));
  }

  function updateLine(id: string, patch: Partial<EstimateLine>) {
    setPrep((cur) => ({
      ...cur,
      lines: cur.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    }));
  }

  async function save(next: EstimatePrep = prep) {
    setError("");
    setBusy(true);
    try {
      const result = await saveEstimatePrepAction(claim.id, next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPrep(result.data);
      toast.success("Estimate worksheet saved");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function draft() {
    setError("");
    setBusy(true);
    try {
      const result = await generateEstimatePrepAction(claim.id, prep.rooms);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPrep(result.data);
      toast.success("Line items drafted from the file");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-brand-gold/15 p-4 sm:p-5">
        <p className="eyebrow">Estimate worksheet</p>
        <h2 className="mt-2 font-serif text-2xl text-brand-white">Prepare the Xactimate estimate</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-brand-slate">
          Enter each room and its dimensions. The worksheet drafts justified line items from the
          file, each with a short defense. Prices stay blank for Xactimate. This is not the official
          estimate.
        </p>
        {error ? <ErrorBanner className="mt-4" message={error} onDismiss={() => setError("")} /> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {editable ? (
            <>
              <Button size="sm" variant="solid" disabled={busy} onClick={() => void draft()}>
                {busy ? "Working…" : "Draft line items"}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void save()}>
                Save worksheet
              </Button>
            </>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link href={`/claims/${claim.id}/estimate-prep`} target="_blank">
              Print worksheet
            </Link>
          </Button>
        </div>
      </section>

      <EstimateSketchPanel
        claimId={claim.id}
        claimNumber={claim.claimNumber}
        prep={prep}
        editable={editable}
        busy={busy}
        onChange={setPrep}
        onSave={save}
      />

      <section className="rounded-2xl border border-brand-gold/15 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="eyebrow">Rooms</p>
          {editable ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setPrep((cur) => ({
                  ...cur,
                  rooms: [
                    ...cur.rooms,
                    { id: newId("room"), name: "", lengthFt: null, widthFt: null, heightFt: null },
                  ],
                }))
              }
            >
              Add room
            </Button>
          ) : null}
        </div>
        {prep.rooms.length === 0 ? (
          <p className="text-sm text-brand-slate">No rooms yet. A bedroom can be entered as 10 ft by 10 ft.</p>
        ) : (
          <div className="space-y-3">
            {prep.rooms.map((room) => {
              const measures = roomMeasures(room);
              return (
                <div key={room.id} className="grid gap-2 sm:grid-cols-5">
                  <div className="sm:col-span-2">
                    <Label>Room</Label>
                    <Input
                      disabled={!editable}
                      value={room.name}
                      onChange={(e) => updateRoom(room.id, { name: e.target.value })}
                      placeholder="Bedroom"
                    />
                  </div>
                  <div>
                    <Label>Length ft</Label>
                    <Input
                      disabled={!editable}
                      inputMode="decimal"
                      value={room.lengthFt ?? ""}
                      onChange={(e) =>
                        updateRoom(room.id, { lengthFt: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </div>
                  <div>
                    <Label>Width ft</Label>
                    <Input
                      disabled={!editable}
                      inputMode="decimal"
                      value={room.widthFt ?? ""}
                      onChange={(e) =>
                        updateRoom(room.id, { widthFt: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </div>
                  <div>
                    <Label>Height ft</Label>
                    <Input
                      disabled={!editable}
                      inputMode="decimal"
                      value={room.heightFt ?? ""}
                      onChange={(e) =>
                        updateRoom(room.id, { heightFt: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </div>
                  <p className="sm:col-span-5 text-xs text-brand-slate">
                    {measures.floorSf
                      ? `Floor ${measures.floorSf} SF · perimeter ${measures.perimeterLf} LF${
                          measures.wallSf ? ` · walls ${measures.wallSf} SF` : " · add height for wall area"
                        }`
                      : "Enter length and width to calculate area."}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-brand-gold/15 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="eyebrow">Line items</p>
          {editable ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setPrep((cur) => ({
                  ...cur,
                  lines: [
                    ...cur.lines,
                    {
                      id: newId("line"),
                      roomId: cur.rooms[0]?.id ?? null,
                      category: "General",
                      description: "",
                      quantity: null,
                      unit: "EA",
                      defense: "",
                      unitPrice: null,
                    },
                  ],
                }))
              }
            >
              Add line
            </Button>
          ) : null}
        </div>
        {prep.lines.length === 0 ? (
          <p className="text-sm text-brand-slate">Draft line items after the rooms are entered.</p>
        ) : (
          <div className="space-y-4">
            {prep.lines.map((line) => (
              <div key={line.id} className="space-y-2 border border-brand-white/10 p-3">
                <div className="grid gap-2 sm:grid-cols-4">
                  <Input
                    disabled={!editable}
                    value={line.category}
                    onChange={(e) => updateLine(line.id, { category: e.target.value })}
                    placeholder="Category"
                  />
                  <Input
                    className="sm:col-span-2"
                    disabled={!editable}
                    value={line.description}
                    onChange={(e) => updateLine(line.id, { description: e.target.value })}
                    placeholder="Line item"
                  />
                  <select
                    disabled={!editable}
                    className="h-10 rounded-md border border-brand-white/10 bg-transparent px-2 text-sm"
                    value={line.roomId ?? ""}
                    onChange={(e) => updateLine(line.id, { roomId: e.target.value || null })}
                  >
                    <option value="">Whole file</option>
                    {prep.rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name || "Room"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input
                    disabled={!editable}
                    inputMode="decimal"
                    value={line.quantity ?? ""}
                    onChange={(e) =>
                      updateLine(line.id, { quantity: e.target.value ? Number(e.target.value) : null })
                    }
                    placeholder="Quantity"
                  />
                  <Input
                    disabled={!editable}
                    value={line.unit}
                    onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                    placeholder="Unit"
                  />
                  <Input
                    disabled={!editable}
                    inputMode="decimal"
                    value={line.unitPrice ?? ""}
                    onChange={(e) =>
                      updateLine(line.id, { unitPrice: e.target.value ? Number(e.target.value) : null })
                    }
                    placeholder="Unit price from Xactimate"
                  />
                </div>
                <Input
                  disabled={!editable}
                  value={line.defense}
                  onChange={(e) => updateLine(line.id, { defense: e.target.value })}
                  placeholder="Why this line belongs on the estimate"
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
