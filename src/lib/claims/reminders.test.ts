import { describe, expect, it } from "vitest";
import { claimReminders, googleCalendarUrl, type ReminderClaim } from "@/lib/claims/reminders";

const now = new Date("2026-11-30T22:00:00.000Z");

function claim(overrides: Partial<ReminderClaim> = {}): ReminderClaim {
  return {
    claimNumber: "BL-26-0099",
    isCatClaim: false,
    contractExecutedDate: "2026-11-20",
    contractSentToInsurerDate: null,
    contractCancelledDate: null,
    scheduledAppointmentDate: "2026-12-03",
    lossInspectedDate: null,
    estimateSentDate: null,
    certifiedPolicyRequestedDate: null,
    dateOfLoss: "2026-11-18",
    claimReportedDate: null,
    isReopenedClaim: false,
    status: "UNDER_REVIEW",
    tasks: [
      {
        id: "task-1",
        title: "Confirm the desk examiner",
        description: "Call the carrier desk and record the name.",
        status: "OPEN",
        dueDate: "2026-12-05",
      },
    ],
    ...overrides,
  };
}

describe("claimReminders", () => {
  it("lists dated file items before recommended follow-ups", () => {
    const rows = claimReminders(claim(), now);
    expect(rows.map((row) => row.key)).toEqual([
      "contract-to-insurer",
      "rescission",
      "appointment",
      "task:task-1",
      "statute:notice",
      "statute:supplemental",
      "statute:suit",
      "statute:pay-or-deny",
      "recommend:policy",
    ]);
    expect(rows[0]).toMatchObject({
      tone: "due",
      dueDate: "2026-11-27",
      title: "Send the executed contract to the insurer",
    });
    expect(rows[1].dueDate).toBe("2026-11-30");
    expect(rows.at(-1)?.tone).toBe("recommended");
    expect(rows.at(-1)?.detail).toContain("not a statutory deadline");
  });

  it("stops fee work when the contract is cancelled", () => {
    const rows = claimReminders(
      claim({ contractCancelledDate: "2026-11-25", tasks: [] }),
      now
    );
    expect(rows.map((row) => row.key)).toEqual([
      "contract-cancelled",
      "statute:notice",
      "statute:supplemental",
      "statute:suit",
      "statute:pay-or-deny",
    ]);
    expect(googleCalendarUrl(rows[0])).toBeNull();
  });

  it("recommends an inspection when none is scheduled", () => {
    const rows = claimReminders(
      claim({
        contractExecutedDate: "2026-11-01",
        contractSentToInsurerDate: "2026-11-05",
        scheduledAppointmentDate: null,
        tasks: [],
        certifiedPolicyRequestedDate: "2026-11-06",
      }),
      now
    );
    expect(rows.find((row) => row.key === "recommend:inspection")?.dueDate).toBe("2026-12-02");
    expect(rows.some((row) => row.key === "statute:notice")).toBe(true);
  });

  it("starts the 60-day pay-or-deny clock from the insurer notice date", () => {
    const rows = claimReminders(
      claim({
        claimReportedDate: "2026-11-19",
        tasks: [],
        certifiedPolicyRequestedDate: "2026-11-20",
        contractSentToInsurerDate: "2026-11-21",
      }),
      now
    );
    expect(rows.find((row) => row.key === "statute:acknowledge")).toMatchObject({
      dueDate: "2026-11-26",
      tone: "statutory",
    });
    expect(rows.find((row) => row.key === "statute:pay-or-deny")).toMatchObject({
      dueDate: "2027-01-18",
      tone: "statutory",
    });
    expect(rows.find((row) => row.key === "statute:supplemental")?.dueDate).toBe("2028-05-18");
    expect(rows.find((row) => row.key === "statute:suit")?.dueDate).toBe("2031-11-18");
    expect(rows.some((row) => row.key === "statute:notice")).toBe(false);
  });

  it("builds an all-day calendar draft without a street address", () => {
    const row = claimReminders(claim(), now).find((item) => item.key === "appointment");
    expect(row).toBeTruthy();
    const url = googleCalendarUrl(row!);
    expect(url).toContain("https://calendar.google.com/calendar/render?");
    expect(url).toContain("dates=20261203%2F20261204");
    expect(url).toContain("ctz=America%2FNew_York");
    expect(url).not.toContain("Court");
  });
});
