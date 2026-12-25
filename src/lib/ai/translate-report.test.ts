import { describe, expect, it } from "vitest";
import { collapseTranslationEntries, expandTranslationEntries } from "@/lib/ai/translate-report";

describe("report translation packing", () => {
  it("keeps short fields intact", () => {
    const parts = { inspection: "Wind lifted shingles on the rear slope." };
    expect(expandTranslationEntries(parts)).toEqual([["inspection", "Wind lifted shingles on the rear slope."]]);
    expect(collapseTranslationEntries(parts, { inspection: "El viento levantó las tejas." })).toEqual({
      inspection: "El viento levantó las tejas.",
    });
  });

  it("splits a long coverage analysis and joins the Spanish pieces", () => {
    const paragraph = "The policy covers sudden wind damage to the dwelling. ".repeat(120);
    const parts = { coverageAnalysis: paragraph };
    const expanded = expandTranslationEntries(parts);
    expect(expanded.length).toBeGreaterThan(1);
    const translated = Object.fromEntries(expanded.map(([key]) => [key, "Texto traducido."]));
    const collapsed = collapseTranslationEntries(parts, translated);
    expect(collapsed.coverageAnalysis).toContain("Texto traducido.");
    expect(collapsed.coverageAnalysis?.split("\n").length).toBe(expanded.length);
  });
});
