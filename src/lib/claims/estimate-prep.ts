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

export type EstimatePrep = {
  rooms: EstimateRoom[];
  lines: EstimateLine[];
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

export function emptyEstimatePrep(): EstimatePrep {
  return { rooms: [], lines: [], updatedAt: null };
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
  return {
    rooms,
    lines,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : null,
  };
}
