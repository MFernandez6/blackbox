import type { SummaryReportPayload, SummaryTextKey } from "@/lib/reports/summary-report";
import { SUMMARY_TEXT_KEYS } from "@/lib/reports/summary-report";
import { translateReportParts } from "@/lib/ai/translate-report";

export async function translateSummaryPayload(
  payload: SummaryReportPayload
): Promise<{ payload: SummaryReportPayload; ok: boolean }> {
  const parts: Record<string, string> = {};
  for (const key of SUMMARY_TEXT_KEYS) {
    parts[`auto.${key}`] = payload.auto.sections[key] ?? "";
    if (payload.saved?.sections[key]) parts[`saved.${key}`] = payload.saved.sections[key] ?? "";
  }
  payload.auto.coverageNotes.forEach((note, index) => {
    parts[`noteTitle.${index}`] = note.title;
    parts[`note.${index}`] = note.lines.join("\n");
  });
  payload.auto.otherPolicies.forEach((policy, index) => {
    parts[`policyTitle.${index}`] = policy.title;
    if (policy.detail) parts[`policyDetail.${index}`] = policy.detail;
  });

  const translated = await translateReportParts(parts);
  const sections = { ...payload.auto.sections };
  for (const key of SUMMARY_TEXT_KEYS) {
    const next = translated.values[`auto.${key}`];
    if (next) sections[key as SummaryTextKey] = next;
  }

  return {
    ok: translated.ok,
    payload: {
      ...payload,
      auto: {
        ...payload.auto,
        sections,
        coverageNotes: payload.auto.coverageNotes.map((note, index) => ({
          ...note,
          title: translated.values[`noteTitle.${index}`] ?? note.title,
          lines: (translated.values[`note.${index}`] ?? note.lines.join("\n")).split("\n").filter(Boolean),
        })),
        otherPolicies: payload.auto.otherPolicies.map((policy, index) => ({
          ...policy,
          title: translated.values[`policyTitle.${index}`] ?? policy.title,
          detail: policy.detail ? translated.values[`policyDetail.${index}`] ?? policy.detail : policy.detail,
        })),
      },
      saved: payload.saved
        ? {
            ...payload.saved,
            sections: Object.fromEntries(
              Object.entries(payload.saved.sections).map(([key, value]) => [
                key,
                translated.values[`saved.${key}`] ?? value,
              ])
            ),
          }
        : null,
    },
  };
}
