import { describe, expect, it } from "vitest";
import { applySpanishSummaryLabels, parseReportLang, STATUS_REPORT_COPY } from "@/lib/reports/report-language";

describe("report language", () => {
  it("treats only es as Spanish", () => {
    expect(parseReportLang("es")).toBe("es");
    expect(parseReportLang("en")).toBe("en");
    expect(parseReportLang(undefined)).toBe("en");
  });

  it("uses Latin American Spanish labels on the status report", () => {
    expect(STATUS_REPORT_COPY.es.coverageAnalysis).toBe("Análisis de cobertura");
    expect(STATUS_REPORT_COPY.es.likelihood).toBe("Probabilidad");
  });

  it("replaces summary report headings without changing the claim number", () => {
    const html =
      "<h1>SUMMARY REPORT</h1><dt>Carrier Claim Number:</dt><dt>Claim Number:</dt><p>BL-26-0001</p>";
    const spanish = applySpanishSummaryLabels(html);
    expect(spanish).toContain("INFORME RESUMEN");
    expect(spanish).toContain("Número de reclamo de la aseguradora:");
    expect(spanish).toContain("Número de reclamo:");
    expect(spanish).toContain("BL-26-0001");
  });
});
