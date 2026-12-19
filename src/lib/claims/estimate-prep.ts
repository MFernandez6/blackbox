export type EstimateRoom = {
  id: string;
  name: string;
  lengthFt: number | null;
  widthFt: number | null;
  heightFt: number | null;
};

export type EstimateLine = {
  id: string;
  roomId: string | null;
  category: string;
  description: string;
  quantity: number | null;
  unit: string;
  defense: string;
  unitPrice: number | null;
};

export type SketchWall = "NORTH" | "SOUTH" | "EAST" | "WEST";
export type SketchOpeningKind = "DOOR" | "WINDOW" | "CLOSET" | "OPENING";

export type SketchOpening = {
  kind: SketchOpeningKind;
  wall: SketchWall;
  offset: number;
  widthFt: number | null;
};

export type SketchDamage = {
  label: string;
  x: number;
  y: number;
  radius: number;
  arrow: boolean;
  arrowX: number | null;
  arrowY: number | null;
};

export type EstimateSketch = {
  id: string;
  roomId: string | null;
  roomName: string;
  sourceDocumentId: string | null;
  lengthFt: number | null;
  widthFt: number | null;
  heightFt: number | null;
  openings: SketchOpening[];
  damageMarks: SketchDamage[];
  notes: string | null;
  createdAt: string;
};

export type EstimatePrep = {
  rooms: EstimateRoom[];
  lines: EstimateLine[];
  sketches: EstimateSketch[];
  updatedAt: string | null;
};

export type RoomMeasures = {
  floorSf: number | null;
  ceilingSf: number | null;
  perimeterLf: number | null;
  wallSf: number | null;
};

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function unit(value: unknown, fallback: number): number {
  const n = num(value);
  if (n === null) return fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

function positive(value: unknown): number | null {
  const n = num(value);
  if (n === null || n <= 0 || n > 500) return null;
  return Math.round(n * 100) / 100;
}

export function roomMeasures(room: EstimateRoom): RoomMeasures {
  const length = room.lengthFt;
  const width = room.widthFt;
  const height = room.heightFt;
  const floor = length && width ? Math.round(length * width * 100) / 100 : null;
  const perimeter = length && width ? Math.round(2 * (length + width) * 100) / 100 : null;
  const walls = perimeter && height ? Math.round(perimeter * height * 100) / 100 : null;
  return { floorSf: floor, ceilingSf: floor, perimeterLf: perimeter, wallSf: walls };
}

const WALLS: SketchWall[] = ["NORTH", "SOUTH", "EAST", "WEST"];
const OPENINGS: SketchOpeningKind[] = ["DOOR", "WINDOW", "CLOSET", "OPENING"];

export function emptyEstimatePrep(): EstimatePrep {
  return { rooms: [], lines: [], sketches: [], updatedAt: null };
}

export function coerceSketchOpening(raw: unknown): SketchOpening | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = String(o.kind ?? "").toUpperCase();
  const wall = String(o.wall ?? "").toUpperCase();
  if (!OPENINGS.includes(kind as SketchOpeningKind) || !WALLS.includes(wall as SketchWall)) return null;
  const offset = num(o.offset);
  return {
    kind: kind as SketchOpeningKind,
    wall: wall as SketchWall,
    offset: offset !== null && offset >= 0 && offset <= 1 ? Math.round(offset * 100) / 100 : 0.5,
    widthFt: positive(o.widthFt),
  };
}

export function coerceSketchDamage(raw: unknown): SketchDamage | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const label = text(o.label, 80);
  if (!label) return null;
  const arrowX = num(o.arrowX);
  const arrowY = num(o.arrowY);
  const radius = num(o.radius);
  return {
    label,
    x: unit(o.x, 0.5),
    y: unit(o.y, 0.5),
    radius: radius !== null && radius > 0 ? Math.round(Math.min(0.45, Math.max(0.06, radius)) * 100) / 100 : 0.12,
    arrow: o.arrow === true || (arrowX !== null && arrowY !== null),
    arrowX: arrowX !== null ? unit(arrowX, 0.5) : null,
    arrowY: arrowY !== null ? unit(arrowY, 0.5) : null,
  };
}

export function coerceEstimateSketch(raw: unknown, index = 0): EstimateSketch | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const roomName = text(o.roomName, 80);
  if (!roomName) return null;
  return {
    id: text(o.id, 40) || `sketch-${index + 1}`,
    roomId: text(o.roomId, 40) || null,
    roomName,
    sourceDocumentId: text(o.sourceDocumentId, 40) || null,
    lengthFt: positive(o.lengthFt),
    widthFt: positive(o.widthFt),
    heightFt: positive(o.heightFt),
    openings: Array.isArray(o.openings)
      ? o.openings.map(coerceSketchOpening).filter((row): row is SketchOpening => row !== null).slice(0, 16)
      : [],
    damageMarks: Array.isArray(o.damageMarks)
      ? o.damageMarks.map(coerceSketchDamage).filter((row): row is SketchDamage => row !== null).slice(0, 20)
      : [],
    notes: text(o.notes, 400) || null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : new Date().toISOString(),
  };
}

export function coerceEstimatePrep(raw: unknown): EstimatePrep {
  if (!raw || typeof raw !== "object") return emptyEstimatePrep();
  const o = raw as Record<string, unknown>;
  const rooms: EstimateRoom[] = Array.isArray(o.rooms)
    ? o.rooms.slice(0, 40).flatMap((row, index) => {
        if (!row || typeof row !== "object") return [];
        const r = row as Record<string, unknown>;
        const name = text(r.name, 80);
        if (!name) return [];
        return [
          {
            id: text(r.id, 40) || `room-${index + 1}`,
            name,
            lengthFt: positive(r.lengthFt),
            widthFt: positive(r.widthFt),
            heightFt: positive(r.heightFt),
          },
        ];
      })
    : [];
  const roomIds = new Set(rooms.map((room) => room.id));
  const lines: EstimateLine[] = Array.isArray(o.lines)
    ? o.lines.slice(0, 200).flatMap((row, index) => {
        if (!row || typeof row !== "object") return [];
        const r = row as Record<string, unknown>;
        const description = text(r.description, 200);
        const defense = text(r.defense, 400);
        if (!description) return [];
        const roomId = text(r.roomId, 40);
        const quantity = num(r.quantity);
        const unitPrice = num(r.unitPrice);
        return [
          {
            id: text(r.id, 40) || `line-${index + 1}`,
            roomId: roomId && roomIds.has(roomId) ? roomId : null,
            category: text(r.category, 60) || "General",
            description,
            quantity: quantity !== null && quantity > 0 && quantity < 100000 ? Math.round(quantity * 100) / 100 : null,
            unit: text(r.unit, 12) || "EA",
            defense,
            unitPrice: unitPrice !== null && unitPrice > 0 && unitPrice < 1000000 ? Math.round(unitPrice * 100) / 100 : null,
          },
        ];
      })
    : [];
  const sketches: EstimateSketch[] = Array.isArray(o.sketches)
    ? o.sketches
        .slice(0, 40)
        .map((row, index) => coerceEstimateSketch(row, index))
        .filter((row): row is EstimateSketch => row !== null)
    : [];
  return {
    rooms,
    lines,
    sketches,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : null,
  };
}
