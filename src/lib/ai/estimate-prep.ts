import { claudeClient, messageText, parseJsonText, resolveModel } from "@/lib/ai/claude";
import {
  coerceEstimatePrep,
  roomMeasures,
  type EstimatePrep,
  type EstimateRoom,
} from "@/lib/claims/estimate-prep";

const DEFAULT_MODEL = "claude-sonnet-4-6";

export type EstimatePrepInput = {
  lossType: string;
  dateOfLoss: string;
  county: string;
  lossDescription: string | null;
  originOfLoss: string | null;
  dwellingType: string | null;
  constructionType: string | null;
  roofCovering: string | null;
  moldObserved: boolean | null;
  contentsDamaged: boolean | null;
  mitigationServices: string | null;
  coverageAnalysis: string | null;
  rooms: EstimateRoom[];
  contents: Array<{ room: string; quantity: number; itemName: string }>;
  photoCount: number;
};

const SYSTEM = `You prepare a public-adjuster estimate worksheet for a Florida property claim. The official estimate will be written later in Xactimate. Your job is to list every repair line the documented loss reasonably supports, from the policyholder's side of the file.

Rules:
- Use only damage and conditions stated in the file facts. Do not invent rooms, damage, or a cause that is not described.
- Prefer a complete justified scope over a carrier-minimal scope. Include tear-out, detach and reset, content manipulation, floor protection, masking, haul-off, and related trades when the described loss supports them.
- Each line needs one short sentence defending why that line belongs on this loss.
- Use the room measurements when a quantity can be calculated. Floor and ceiling square feet are length times width. Wall square feet are perimeter times height. If a measurement is missing, leave quantity null.
- Never include a price, a unit cost, or a total. Xactimate supplies pricing.
- Do not decide coverage. Do not mention a fee.
- Write in English.
- Return ONLY JSON:
{
  "lines": [
    {
      "roomId": string|null,
      "category": string,
      "description": string,
      "quantity": number|null,
      "unit": "SF"|"LF"|"EA"|"HR"|"SQ",
      "defense": string
    }
  ]
}`;

export async function draftEstimatePrep(input: EstimatePrepInput): Promise<EstimatePrep["lines"]> {
  const client = claudeClient("the estimate worksheet");
  const model = resolveModel("ANTHROPIC_ESTIMATE_MODEL", DEFAULT_MODEL);
  const rooms = input.rooms.map((room) => ({
    id: room.id,
    name: room.name,
    lengthFt: room.lengthFt,
    widthFt: room.widthFt,
    heightFt: room.heightFt,
    measures: roomMeasures(room),
  }));

  const message = await client.messages.create({
    model,
    max_tokens: 4096,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `File facts:\n${JSON.stringify(
          {
            lossType: input.lossType,
            dateOfLoss: input.dateOfLoss,
            county: input.county,
            lossDescription: input.lossDescription,
            originOfLoss: input.originOfLoss,
            dwellingType: input.dwellingType,
            constructionType: input.constructionType,
            roofCovering: input.roofCovering,
            moldObserved: input.moldObserved,
            contentsDamaged: input.contentsDamaged,
            mitigationServices: input.mitigationServices,
            coverageAnalysis: input.coverageAnalysis,
            rooms,
            contents: input.contents,
            photoCount: input.photoCount,
          },
          null,
          2
        )}`,
      },
    ],
  });

  const parsed = parseJsonText<{ lines?: unknown }>(messageText(message));
  const prep = coerceEstimatePrep({ rooms: input.rooms, lines: parsed.lines ?? [] });
  const lines = prep.lines.filter((line) => line.defense);
  if (!lines.length) {
    throw new Error("The worksheet came back with no justified line items. Add the loss facts and try again.");
  }
  return lines;
}
