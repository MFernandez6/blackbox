import { describe, expect, it } from "vitest";
import { coerceEstimatePrep, roomMeasures } from "@/lib/claims/estimate-prep";

describe("estimate prep", () => {
  it("measures a 10 by 10 room from the entered dimensions", () => {
    expect(
      roomMeasures({
        id: "bedroom",
        name: "Bedroom",
        lengthFt: 10,
        widthFt: 10,
        heightFt: 8,
      })
    ).toEqual({ floorSf: 100, ceilingSf: 100, perimeterLf: 40, wallSf: 320 });
  });

  it("keeps a drafted line and drops a zero unit price", () => {
    const prep = coerceEstimatePrep({
      rooms: [{ id: "bedroom", name: "Bedroom", lengthFt: 10, widthFt: 10 }],
      lines: [
        { description: "", defense: "Missing the line itself." },
        {
          roomId: "bedroom",
          description: "Paint walls",
          defense: "Wall finish is required where the loss damaged the painted surface.",
          quantity: 320,
          unit: "SF",
          unitPrice: 0,
        },
      ],
    });
    expect(prep.lines).toHaveLength(1);
    expect(prep.lines[0]?.unitPrice).toBeNull();
  });
});
