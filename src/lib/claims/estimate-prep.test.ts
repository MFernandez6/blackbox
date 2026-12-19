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

  it("keeps a bedroom sketch and drops an opening with no wall", () => {
    const prep = coerceEstimatePrep({
      sketches: [
        {
          roomName: "Bedroom",
          lengthFt: 10,
          widthFt: 10,
          openings: [
            { kind: "DOOR", wall: "SOUTH", offset: 0.2, widthFt: 3 },
            { kind: "WINDOW", wall: "UP", offset: 0.5 },
          ],
        },
      ],
    });
    expect(prep.sketches).toHaveLength(1);
    expect(prep.sketches[0]?.openings).toHaveLength(1);
    expect(prep.sketches[0]?.lengthFt).toBe(10);
  });

  it("keeps a labeled damage circle and drops a mark with no label", () => {
    const prep = coerceEstimatePrep({
      sketches: [
        {
          roomName: "Bedroom",
          damageMarks: [
            { label: "ceiling staining", x: 0.4, y: 0.3, radius: 0.15, arrow: true, arrowX: 0.8, arrowY: 0.1 },
            { label: "", x: 0.2, y: 0.2 },
          ],
        },
      ],
    });
    expect(prep.sketches[0]?.damageMarks).toHaveLength(1);
    expect(prep.sketches[0]?.damageMarks[0]?.label).toBe("ceiling staining");
    expect(prep.sketches[0]?.damageMarks[0]?.arrow).toBe(true);
  });
});
