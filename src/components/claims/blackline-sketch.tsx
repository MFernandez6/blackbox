import type { EstimateSketch, SketchDamage, SketchOpening } from "@/lib/claims/estimate-prep";
import { roomMeasures } from "@/lib/claims/estimate-prep";

const GOLD = "#C4A35A";
const INK = "#1A1A1A";
const DAMAGE = "#9B2C2C";

function wallPoint(
  wall: SketchOpening["wall"],
  offset: number,
  box: { x: number; y: number; w: number; h: number }
) {
  if (wall === "NORTH") return { x: box.x + box.w * offset, y: box.y };
  if (wall === "SOUTH") return { x: box.x + box.w * offset, y: box.y + box.h };
  if (wall === "WEST") return { x: box.x, y: box.y + box.h * offset };
  return { x: box.x + box.w, y: box.y + box.h * offset };
}

function damageMark(
  mark: SketchDamage,
  index: number,
  box: { x: number; y: number; w: number; h: number }
) {
  const cx = box.x + box.w * mark.x;
  const cy = box.y + box.h * mark.y;
  const r = Math.max(10, Math.min(box.w, box.h) * mark.radius);
  const tailX = mark.arrowX !== null ? box.x + box.w * mark.arrowX : Math.min(400, cx + r + 28);
  const tailY = mark.arrowY !== null ? box.y + box.h * mark.arrowY : Math.max(56, cy - r - 18);
  const labelX = Math.min(400, Math.max(16, tailX + 4));
  const labelY = Math.min(318, Math.max(58, tailY - 4));
  return (
    <g key={`${mark.label}-${index}`}>
      <circle cx={cx} cy={cy} r={r} fill="rgba(155,44,44,0.12)" stroke={DAMAGE} strokeWidth="1.6" strokeDasharray="4 3" />
      {mark.arrow ? (
        <g>
          <defs>
            <marker id={`damage-arrow-${index}`} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" fill={DAMAGE} />
            </marker>
          </defs>
          <line
            x1={tailX}
            y1={tailY}
            x2={cx}
            y2={cy}
            stroke={DAMAGE}
            strokeWidth="1.4"
            markerEnd={`url(#damage-arrow-${index})`}
          />
        </g>
      ) : null}
      <text x={labelX} y={labelY} fill={DAMAGE} fontSize="9" fontFamily="ui-sans-serif, system-ui">
        {mark.label}
      </text>
    </g>
  );
}

function openingMark(opening: SketchOpening, box: { x: number; y: number; w: number; h: number }) {
  const point = wallPoint(opening.wall, opening.offset, box);
  const horizontal = opening.wall === "NORTH" || opening.wall === "SOUTH";
  const span = opening.kind === "WINDOW" ? 18 : 22;
  if (opening.kind === "DOOR") {
    const swing = opening.wall === "SOUTH" || opening.wall === "EAST" ? -1 : 1;
    return (
      <g key={`${opening.kind}-${opening.wall}-${opening.offset}`}>
        <line
          x1={horizontal ? point.x - span / 2 : point.x}
          y1={horizontal ? point.y : point.y - span / 2}
          x2={horizontal ? point.x + span / 2 : point.x}
          y2={horizontal ? point.y : point.y + span / 2}
          stroke="#fff"
          strokeWidth="5"
        />
        <path
          d={
            horizontal
              ? `M ${point.x - span / 2} ${point.y} A ${span} ${span} 0 0 ${swing > 0 ? 1 : 0} ${point.x - span / 2} ${point.y + swing * span}`
              : `M ${point.x} ${point.y - span / 2} A ${span} ${span} 0 0 ${swing > 0 ? 1 : 0} ${point.x + swing * span} ${point.y - span / 2}`
          }
          fill="none"
          stroke={INK}
          strokeWidth="1.2"
        />
      </g>
    );
  }
  return (
    <g key={`${opening.kind}-${opening.wall}-${opening.offset}`}>
      <line
        x1={horizontal ? point.x - span / 2 : point.x}
        y1={horizontal ? point.y : point.y - span / 2}
        x2={horizontal ? point.x + span / 2 : point.x}
        y2={horizontal ? point.y : point.y + span / 2}
        stroke={opening.kind === "WINDOW" ? GOLD : INK}
        strokeWidth={opening.kind === "WINDOW" ? 4 : 3}
      />
    </g>
  );
}

export function BlacklineSketch({
  sketch,
  claimNumber,
}: {
  sketch: EstimateSketch;
  claimNumber?: string;
}) {
  const length = sketch.lengthFt ?? 10;
  const width = sketch.widthFt ?? 10;
  const scale = 220 / Math.max(length, width);
  const box = {
    x: 90,
    y: 78,
    w: Math.max(80, width * scale),
    h: Math.max(80, length * scale),
  };
  const measures = roomMeasures({
    id: sketch.roomId ?? sketch.id,
    name: sketch.roomName,
    lengthFt: sketch.lengthFt,
    widthFt: sketch.widthFt,
    heightFt: sketch.heightFt,
  });
  const dimL = sketch.lengthFt ? `${sketch.lengthFt}'` : "—";
  const dimW = sketch.widthFt ? `${sketch.widthFt}'` : "—";

  return (
    <svg
      viewBox="0 0 420 360"
      role="img"
      aria-label={`BLACKLINE sketch of ${sketch.roomName}`}
      className="h-auto w-full max-w-xl bg-white"
    >
      <rect x="0" y="0" width="420" height="360" fill="#fff" />
      <rect x="0" y="0" width="420" height="46" fill="#111" />
      <image href="/brand/blackline-logo.png" x="12" y="6" width="86" height="34" preserveAspectRatio="xMinYMid meet" />
      <text x="112" y="20" fill={GOLD} fontSize="11" fontFamily="Georgia, serif">
        BLACKLINE SKETCH
      </text>
      <text x="112" y="36" fill="#ddd" fontSize="9" fontFamily="ui-sans-serif, system-ui">
        {sketch.roomName}
        {claimNumber ? ` · ${claimNumber}` : ""}
      </text>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#faf7f0" stroke={INK} strokeWidth="3" />
      {sketch.openings.map((opening) => openingMark(opening, box))}
      {(sketch.damageMarks ?? []).map((mark, index) => damageMark(mark, index, box))}
      <text x={box.x + box.w / 2} y={box.y + box.h / 2} textAnchor="middle" fill={INK} fontSize="13" fontFamily="Georgia, serif">
        {sketch.roomName}
      </text>
      <text x={box.x + box.w / 2} y={box.y - 12} textAnchor="middle" fill={INK} fontSize="11">
        {dimW}
      </text>
      <text
        x={box.x - 16}
        y={box.y + box.h / 2}
        textAnchor="middle"
        fill={INK}
        fontSize="11"
        transform={`rotate(-90 ${box.x - 16} ${box.y + box.h / 2})`}
      >
        {dimL}
      </text>
      <text x="24" y="330" fill="#444" fontSize="10">
        {measures.floorSf ? `Floor ${measures.floorSf} SF` : "Dimensions pending"}
        {measures.perimeterLf ? ` · Perimeter ${measures.perimeterLf} LF` : ""}
        {sketch.heightFt ? ` · Height ${sketch.heightFt} ft` : ""}
      </text>
      <text x="24" y="346" fill="#666" fontSize="9">
        Prepared from the field sketch. Not a survey.
      </text>
    </svg>
  );
}
