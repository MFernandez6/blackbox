import type { Prisma } from "@prisma/client";

/** Every non-archived claim. HQ decides what counts as open (same terminal statuses as `/api/hq/summary`). */
export const hqClaimScope = { isArchived: false } as const;

const openTask = { status: { in: ["OPEN", "IN_PROGRESS"] } } satisfies Prisma.ClaimTaskWhereInput;

/** The only columns HQ may read for the claims list. No contact details, notes, or documents. */
export const hqClaimSelect = {
  id: true,
  claimNumber: true,
  insurerClaimNumber: true,
  status: true,
  lossType: true,
  moldObserved: true,
  dateOfLoss: true,
  createdAt: true,
  propertyAddress: true,
  zipCode: true,
  county: true,
  carrierName: true,
  policyNumber: true,
  estimatedValue: true,
  contingencyFeePercent: true,
  scheduledAppointmentDate: true,
  lossInspectedDate: true,
  assignedAdjuster: { select: { name: true } },
  claimants: {
    select: { firstName: true, lastName: true },
    orderBy: [{ isPrimaryContact: "desc" }, { createdAt: "asc" }],
    take: 1,
  },
  tasks: {
    where: openTask,
    select: { title: true, dueDate: true },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 1,
  },
  auditEvents: {
    select: { summary: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
  _count: { select: { documents: true } },
} satisfies Prisma.ClaimSelect;

export type HqClaimRow = Prisma.ClaimGetPayload<{ select: typeof hqClaimSelect }>;

const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const money = (value: { toString(): string } | null) => {
  if (value === null) return null;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : null;
};
const text = (value: string, max: number) => value.trim().slice(0, max);

/** Last four characters only. The full number is available through the explicit reveal route. */
export function policyLast4(policyNumber: string | null) {
  const compact = policyNumber?.replace(/\s+/g, "") ?? "";
  return compact ? compact.slice(-4) : null;
}

export function hqClaim(row: HqClaimRow) {
  const claimant = row.claimants[0];
  const task = row.tasks[0];
  const activity = row.auditEvents[0];
  return {
    id: row.id,
    claimNumber: row.claimNumber,
    insurerClaimNumber: row.insurerClaimNumber?.trim() || null,
    status: row.status,
    lossType: row.lossType,
    moldObserved: row.moldObserved === true,
    dateOfLoss: day(row.dateOfLoss) as string,
    openedAt: row.createdAt.toISOString(),
    county: text(row.county, 80),
    lossAddress: text(`${row.propertyAddress}, ${row.zipCode}`, 250),
    carrier: row.carrierName?.trim() || null,
    insured: claimant ? text(`${claimant.firstName} ${claimant.lastName}`, 250) : null,
    policyLast4: policyLast4(row.policyNumber),
    assignedAdjuster: row.assignedAdjuster?.name.trim() || null,
    estimatedValue: money(row.estimatedValue),
    feePercent: money(row.contingencyFeePercent) ?? 0,
    documentCount: row._count.documents,
    appointmentDate: day(row.scheduledAppointmentDate),
    inspectedDate: day(row.lossInspectedDate),
    nextAction: task ? { title: text(task.title, 250), dueDate: day(task.dueDate) } : null,
    lastActivity: activity
      ? { summary: text(activity.summary, 250), at: activity.createdAt.toISOString() }
      : null,
  };
}

export const hqTimelineSelect = {
  action: true,
  summary: true,
  createdAt: true,
} satisfies Prisma.ClaimAuditEventSelect;

export function hqTimelineEvent(event: { action: string; summary: string; createdAt: Date }) {
  return {
    action: text(event.action, 80),
    summary: text(event.summary, 250),
    at: event.createdAt.toISOString(),
  };
}
