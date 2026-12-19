import { describe, expect, it } from "vitest";
import {
  emptyHeaderValues,
  emptyTextValues,
  renderSummaryReportHtml,
  resolveSummaryReport,
  type SummaryReportPayload,
} from "@/lib/reports/summary-report";

function payload(): SummaryReportPayload {
  const header = emptyHeaderValues();
  header.claimNumber = "BL-26-0014";
  header.insured = "Sample Insured";
  header.coverageA = "$ 250,000.00";
  return {
    claim: { id: "claim", claimNumber: "BL-26-0014", isArchived: false },
    auto: {
      header,
      sections: emptyTextValues(),
      otherPolicies: [],
      coverageNotes: [
        {
          title: "Homeowners",
          lines: [
            "Test Carrier · Policy TEST-POLICY",
            "Coverage A — Dwelling: $ 250,000.00",
            "Deductible: 2% hurricane",
            "Water backup is limited to the endorsement on file.",
          ],
        },
      ],
    },
    saved: null,
  };
}

describe("summary report coverage analysis", () => {
  it("prints parsed policy analysis with the coverage section", () => {
    const html = renderSummaryReportHtml(resolveSummaryReport(payload()));
    expect(html).toContain("Coverage analysis:");
    expect(html).toContain("Water backup is limited to the endorsement on file.");
    expect(html).toContain("Deductible: 2% hurricane");
    expect(html).toContain("BL-26-0014");
  });

  it("still renders an older payload that has no coverage notes", () => {
    const older = payload();
    delete (older.auto as { coverageNotes?: unknown }).coverageNotes;
    const html = renderSummaryReportHtml(resolveSummaryReport(older));
    expect(html).toContain("Limits of Liability:");
    expect(html).not.toContain("Coverage analysis:");
  });
});
