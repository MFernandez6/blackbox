import {
  CONTRACT_TO_INSURER_TARGET_DAYS,
  CITE_RESCISSION,
  rescissionDeadline,
} from "@/lib/compliance/florida-pa";

export type ReminderTone = "due" | "statutory" | "recommended";

export type ReminderTask = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueDate: string | null;
};

export type ReminderClaim = {
  claimNumber: string;
  isCatClaim: boolean;
  contractExecutedDate: string | null;
  contractSentToInsurerDate: string | null;
  contractCancelledDate: string | null;
  scheduledAppointmentDate: string | null;
  lossInspectedDate: string | null;
  estimateSentDate: string | null;
  certifiedPolicyRequestedDate: string | null;
  dateOfLoss: string | null;
  claimReportedDate: string | null;
  isReopenedClaim: boolean;
  status: string | null;
  tasks: ReminderTask[];
};

export type ClaimReminder = {
  key: string;
  tone: ReminderTone;
  title: string;
  detail: string;
  dueDate: string | null;
  calendarTitle: string;
  calendarDetails: string;
};

const OPEN_TASK = new Set(["OPEN", "IN_PROGRESS"]);
const CARRIER_CLOCK_CLOSED = new Set(["SETTLED", "DENIED", "CLOSED"]);
const ACK_DAYS = 7;
const PAY_OR_DENY_DAYS = 60;
const ACK_VISIBLE_DAYS = 21;

const CITE_ACK = "Fla. Stat. § 627.70131(1)(a)";
const CITE_PAY = "Fla. Stat. § 627.70131(7)(a)";
const CITE_NOTICE = "Fla. Stat. § 627.70132(2)";
const CITE_SUIT = "Fla. Stat. § 95.11(2)(e)";

export function calendarDay(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function firmToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addCalendarDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addCalendarMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCMonth(date.getUTCMonth() + months);
  if (date.getUTCDate() !== day) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

function notBefore(date: string, today: string) {
  return date < today ? today : date;
}

function item(
  claimNumber: string,
  key: string,
  tone: ReminderTone,
  title: string,
  detail: string,
  dueDate: string | null
): ClaimReminder {
  return {
    key,
    tone,
    title,
    detail,
    dueDate,
    calendarTitle: `${claimNumber} · ${title}`,
    calendarDetails: `${claimNumber}. ${detail} Confirm the date in BLACKBOX before relying on it.`,
  };
}

function statutoryReminders(claim: ReminderClaim, today: string): ClaimReminder[] {
  const rows: ClaimReminder[] = [];
  const loss = calendarDay(claim.dateOfLoss);
  const reported = calendarDay(claim.claimReportedDate);
  const carrierOpen = !CARRIER_CLOCK_CLOSED.has(claim.status ?? "");

  if (reported && carrierOpen) {
    const acknowledge = addCalendarDays(reported, ACK_DAYS);
    if (acknowledge >= addCalendarDays(today, -ACK_VISIBLE_DAYS)) {
      rows.push(
        item(
          claim.claimNumber,
          "statute:acknowledge",
          "statutory",
          "Insurer acknowledgment",
          `Within ${ACK_DAYS} calendar days after a claim communication, the insurer must review and acknowledge it unless it pays in that time or the delay is beyond its control. ${CITE_ACK}.`,
          acknowledge
        )
      );
    }
    rows.push(
      item(
        claim.claimNumber,
        "statute:pay-or-deny",
        "statutory",
        "Insurer must pay or deny",
        `Within ${PAY_OR_DENY_DAYS} days after the insurer receives notice, it must pay or deny the claim or a portion of it, with a written explanation, unless factors beyond its control apply. Interest can run from the notice date. Mediation or a late reply to an insurer request can toll this date. ${CITE_PAY}.`,
        addCalendarDays(reported, PAY_OR_DENY_DAYS)
      )
    );
  } else if (!reported && carrierOpen) {
    rows.push(
      item(
        claim.claimNumber,
        "statute:pay-or-deny",
        "statutory",
        "Insurer must pay or deny",
        `The ${PAY_OR_DENY_DAYS}-day clock starts the day the insurer receives notice. Record that date to set it. ${CITE_PAY}.`,
        null
      )
    );
  }

  if (loss && !reported) {
    rows.push(
      item(
        claim.claimNumber,
        "statute:notice",
        "statutory",
        claim.isReopenedClaim ? "Notice of the reopened claim" : "Notice of the claim",
        `A claim or reopened claim is barred unless notice is given within 1 year after the date of loss. For a hurricane, tornado, windstorm, severe rain, or other weather event, that date can be landfall or the NOAA verification date. ${CITE_NOTICE}.`,
        addCalendarMonths(loss, 12)
      )
    );
  }

  if (loss) {
    rows.push(
      item(
        claim.claimNumber,
        "statute:supplemental",
        "statutory",
        "Supplemental claim notice",
        `A supplemental claim is barred unless notice is given within 18 months after the date of loss. ${CITE_NOTICE}.`,
        addCalendarMonths(loss, 18)
      )
    );
    rows.push(
      item(
        claim.claimNumber,
        "statute:suit",
        "statutory",
        "Deadline to sue the insurer",
        `An action for breach of a property insurance contract must be brought within 5 years, running from the date of loss. ${CITE_SUIT}.`,
        addCalendarMonths(loss, 60)
      )
    );
  }

  return rows;
}

/** Dates already on the file, statutory periods, then follow-ups the adjuster can put on a calendar. */
export function claimReminders(claim: ReminderClaim, now: Date = new Date()): ClaimReminder[] {
  const today = firmToday(now);
  const due: ClaimReminder[] = [];
  const recommended: ClaimReminder[] = [];
  const cancelled = Boolean(claim.contractCancelledDate);

  if (cancelled) {
    due.push(
      item(
        claim.claimNumber,
        "contract-cancelled",
        "due",
        "Contract cancelled",
        "The insured cancelled the contract. No fee is owed on this file.",
        null
      )
    );
  } else {
    const rescission = rescissionDeadline({
      contractExecutedDate: claim.contractExecutedDate,
      dateOfLoss: claim.dateOfLoss,
      isEmergencyLoss: claim.isCatClaim,
      now,
    });
    if (rescission?.isOpen) {
      const day = calendarDay(rescission.deadline);
      due.push(
        item(
          claim.claimNumber,
          "rescission",
          "due",
          "Insured can cancel the contract",
          `${rescission.basis}. ${CITE_RESCISSION}.`,
          day
        )
      );
    }

    const executed = calendarDay(claim.contractExecutedDate);
    if (executed && !claim.contractSentToInsurerDate) {
      due.push(
        item(
          claim.claimNumber,
          "contract-to-insurer",
          "due",
          "Send the executed contract to the insurer",
          `Firm target, ${CONTRACT_TO_INSURER_TARGET_DAYS} days after the contract was executed.`,
          addCalendarDays(executed, CONTRACT_TO_INSURER_TARGET_DAYS)
        )
      );
    }

    const appointment = calendarDay(claim.scheduledAppointmentDate);
    if (appointment && !claim.lossInspectedDate) {
      due.push(
        item(
          claim.claimNumber,
          "appointment",
          "due",
          "Property appointment",
          "The inspection appointment is on the file and the loss is not marked inspected.",
          appointment
        )
      );
    }
  }

  for (const task of claim.tasks) {
    const day = calendarDay(task.dueDate);
    if (!OPEN_TASK.has(task.status) || !day) continue;
    due.push(
      item(
        claim.claimNumber,
        `task:${task.id}`,
        "due",
        task.title,
        task.description?.trim() || "Open task on this file.",
        day
      )
    );
  }

  if (!cancelled) {
    if (!claim.contractExecutedDate) {
      recommended.push(
        item(
          claim.claimNumber,
          "recommend:contract",
          "recommended",
          "Record the executed contract",
          "The file has no executed-contract date. This follow-up is a file reminder, not a statutory deadline.",
          addCalendarDays(today, 1)
        )
      );
    }
    if (!claim.scheduledAppointmentDate && !claim.lossInspectedDate) {
      recommended.push(
        item(
          claim.claimNumber,
          "recommend:inspection",
          "recommended",
          "Schedule the inspection",
          "No appointment or inspection date is on the file. This follow-up is a file reminder, not a statutory deadline.",
          addCalendarDays(today, 2)
        )
      );
    }
    const inspected = calendarDay(claim.lossInspectedDate);
    if (inspected && !claim.estimateSentDate) {
      recommended.push(
        item(
          claim.claimNumber,
          "recommend:estimate",
          "recommended",
          "Send the estimate",
          "The loss is inspected and the estimate has not been marked sent. This follow-up is a file reminder, not a statutory deadline.",
          notBefore(addCalendarDays(inspected, 3), today)
        )
      );
    }
    if (!claim.certifiedPolicyRequestedDate) {
      recommended.push(
        item(
          claim.claimNumber,
          "recommend:policy",
          "recommended",
          "Request the certified policy",
          "A certified policy request is not on the file. This follow-up is a file reminder, not a statutory deadline.",
          addCalendarDays(today, 2)
        )
      );
    }
  }

  const statutory = statutoryReminders(claim, today);
  const byDate = (a: ClaimReminder, b: ClaimReminder) =>
    (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99");
  due.sort(byDate);
  statutory.sort(byDate);
  recommended.sort(byDate);
  return [...due, ...statutory, ...recommended];
}

/** All-day Google Calendar draft. The end date is exclusive. */
export function googleCalendarUrl(reminder: ClaimReminder): string | null {
  if (!reminder.dueDate) return null;
  const start = reminder.dueDate.replaceAll("-", "");
  const end = addCalendarDays(reminder.dueDate, 1).replaceAll("-", "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: reminder.calendarTitle,
    dates: `${start}/${end}`,
    details: reminder.calendarDetails,
    ctz: "America/New_York",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
