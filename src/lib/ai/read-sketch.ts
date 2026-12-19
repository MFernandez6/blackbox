import { claudeClient, messageText, parseJsonText, resolveModel } from "@/lib/ai/claude";
import {
  coerceEstimateSketch,
  type EstimateSketch,
} from "@/lib/claims/estimate-prep";

const DEFAULT_MODEL = "claude-haiku-4-5";

export type SketchReadHints = {
  roomName: string;
  lengthFt: number | null;
  widthFt: number | null;
  heightFt: number | null;
};

function mediaType(mime: string): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  if (mime.includes("png")) return "image/png";
  if (mime.includes("webp")) return "image/webp";
  if (mime.includes("gif")) return "image/gif";
  return "image/jpeg";
}

const SYSTEM = `You read a hand drawing or field sketch of one room for a public adjuster.
Return only what the drawing shows. Do not invent a measurement, a door, a window, or a damage mark that is not drawn or labeled.
If a dimension is not written on the drawing, return null for that dimension.
Use NORTH as the top of the drawing unless the drawing marks a different north.
Capture circled or hatched damage areas, arrows, and handwritten labels such as "ceiling staining". Copy each label as written. Place x and y at the center of the marked area, from 0 to 1, with x left to right and y top to bottom. If an arrow points at the mark, set arrow true and put arrowX/arrowY at the tail of the arrow.
Return ONLY JSON:
{
  "roomName": string,
  "lengthFt": number|null,
  "widthFt": number|null,
  "heightFt": number|null,
  "openings": [
    { "kind": "DOOR"|"WINDOW"|"CLOSET"|"OPENING", "wall": "NORTH"|"SOUTH"|"EAST"|"WEST", "offset": number, "widthFt": number|null }
  ],
  "damageMarks": [
    { "label": string, "x": number, "y": number, "radius": number, "arrow": boolean, "arrowX": number|null, "arrowY": number|null }
  ],
  "notes": string|null
}
offset is 0 to 1 along that wall, from the left or top corner.
radius is the size of the circled area, from 0.06 to 0.45 of the room.`;

export async function readRoomSketch(opts: {
  bytes: Buffer;
  mimeType: string;
  hints: SketchReadHints;
}): Promise<EstimateSketch> {
  const client = claudeClient("the room sketch");
  const model = resolveModel("ANTHROPIC_SKETCH_MODEL", DEFAULT_MODEL);
  const message = await client.messages.create({
    model,
    max_tokens: 1400,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType(opts.mimeType),
              data: opts.bytes.toString("base64"),
            },
          },
          {
            type: "text",
            text: `Adjuster room name: ${opts.hints.roomName || "Room"}.
Worksheet dimensions if the drawing has none: length ${opts.hints.lengthFt ?? "unknown"} ft, width ${opts.hints.widthFt ?? "unknown"} ft, height ${opts.hints.heightFt ?? "unknown"} ft.
Read the drawing. JSON only.`,
          },
        ],
      },
    ],
  });

  const parsed = parseJsonText<Record<string, unknown>>(messageText(message));
  const sketch = coerceEstimateSketch({
    ...parsed,
    roomName: typeof parsed.roomName === "string" && parsed.roomName.trim() ? parsed.roomName : opts.hints.roomName,
    lengthFt: parsed.lengthFt ?? opts.hints.lengthFt,
    widthFt: parsed.widthFt ?? opts.hints.widthFt,
    heightFt: parsed.heightFt ?? opts.hints.heightFt,
    createdAt: new Date().toISOString(),
  });
  if (!sketch) {
    throw new Error("The drawing could not be read as a room sketch. Try a clearer photo.");
  }
  return sketch;
}
