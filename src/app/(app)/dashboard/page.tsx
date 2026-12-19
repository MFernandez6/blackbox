import { Suspense } from "react";
import type { ClaimStatus, LossType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession, canEdit } from "@/lib/auth";
import { OPEN_STATUSES } from "@/lib/claims/labels";
import {
  DashboardClient,
  type DashboardClaimRow,
} from "@/components/claims/dashboard-client";
import { DashboardMyWork } from "@/components/claims/dashboard-my-work";
import { claimReminders } from "@/lib/claims/reminders";
import { DashboardSkeleton } from "@/components/claims/dashboard-skeleton";

export const dynamic = "force-dynamic";

type SearchParams = {
  q?: string;
  status?: string;
  adjuster?: string;
  lossType?: string;
  from?: string;
  to?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

const PAGE_SIZE = 50;

async function DashboardData({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSession();
  if (!session) return null;

  const statuses = (searchParams.status?.split(",").filter(Boolean) ??
    []) as ClaimStatus[];
  const lossType = searchParams.lossType as LossType | undefined;
  const sort = searchParams.sort ?? "updatedAt";
  const dir = searchParams.dir === "asc" ? "asc" : "desc";

  const scopeWhere: Prisma.ClaimWhereInput = {
    isArchived: false,
  };
  if (session.user.role === "ADJUSTER") {
    scopeWhere.assignedAdjusterId = session.user.id;
  }

  const where: Prisma.ClaimWhereInput = { ...scopeWhere };

  if (statuses.length) where.status = { in: statuses };
  if (searchParams.adjuster) where.assignedAdjusterId = searchParams.adjuster;
  if (lossType) where.lossType = lossType;
  if (searchParams.from || searchParams.to) {
    where.dateOfLoss = {};
    if (searchParams.from) where.dateOfLoss.gte = new Date(searchParams.from);
    if (searchParams.to) where.dateOfLoss.lte = new Date(searchParams.to);
  }
  if (searchParams.q) {
    const q = searchParams.q.trim();
    where.OR = [
      { claimNumber: { contains: q, mode: "insensitive" } },
      { insurerClaimNumber: { contains: q, mode: "insensitive" } },
      { policyNumber: { contains: q, mode: "insensitive" } },
      { carrierName: { contains: q, mode: "insensitive" } },
      { propertyAddress: { contains: q, mode: "insensitive" } },
      { county: { contains: q, mode: "insensitive" } },
      { zipCode: { contains: q, mode: "insensitive" } },
      { sourceIntakeNumber: { contains: q, mode: "insensitive" } },
      {
        claimants: {
          some: {
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
            ],
          },
        },
      },
    ];
  }

  const orderBy: Prisma.ClaimOrderByWithRelationInput = (() => {
    switch (sort) {
      case "claimNumber":
        return { claimNumber: dir };
      case "insurerClaimNumber":
        return { insurerClaimNumber: dir };
      case "status":
        return { status: dir };
      case "lossType":
        return { lossType: dir };
      case "dateOfLoss":
        return { dateOfLoss: dir };
      case "estimatedValue":
        return { estimatedValue: dir };
      case "adjuster":
        return { assignedAdjuster: { name: dir } };
      case "daysOpen":
      case "createdAt":
        return { createdAt: dir };
      case "claimant":
        return { updatedAt: dir };
      default:
        return { updatedAt: dir };
    }
  })();

  const requestedPage = Math.max(1, Number.parseInt(searchParams.page ?? "1", 10) || 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const taskWhere: Prisma.ClaimTaskWhereInput = {
    status: { in: ["OPEN", "IN_PROGRESS"] },
    claim: scopeWhere,
    OR: [
      { assignedToId: session.user.id },
      ...(session.user.role === "ADMIN"
        ? [{ assignedToId: null as string | null }]
        : []),
    ],
  };

  const [
    claims,
    claimTotal,
    adjusters,
    statusGroups,
    openAgg,
    myTasks,
    assignedClaims,
    openClaimsForWork,
    openTasks,
    recentNotes,
    recentClaims,
  ] = await Promise.all([
    prisma.claim.findMany({
      where,
      orderBy,
      skip: (requestedPage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        claimNumber: true,
        insurerClaimNumber: true,
        status: true,
        lossType: true,
        dateOfLoss: true,
        estimatedValue: true,
        updatedAt: true,
        createdAt: true,
        assignedAdjusterId: true,
        claimants: {
          where: { isPrimaryContact: true },
          take: 1,
          select: { firstName: true, lastName: true },
        },
        assignedAdjuster: { select: { name: true } },
      },
    }),
    prisma.claim.count({ where }),
    prisma.adjuster.findMany({
      where: { isActive: true, role: { in: ["ADMIN", "ADJUSTER"] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.claim.groupBy({
      by: ["status"],
      where: scopeWhere,
      _count: { _all: true },
    }),
    prisma.claim.aggregate({
      where: {
        ...scopeWhere,
        status: { in: OPEN_STATUSES },
      },
      _count: { _all: true },
      _sum: { estimatedValue: true },
    }),
    prisma.claimTask.findMany({
      where: taskWhere,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 8,
      include: { claim: { select: { id: true, claimNumber: true } } },
    }),
    prisma.claim.findMany({
      where: { ...scopeWhere, assignedAdjusterId: session.user.id },
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { claimants: { where: { isPrimaryContact: true }, take: 1 } },
    }),
    prisma.claim.findMany({
      where: {
        ...scopeWhere,
        status: { in: OPEN_STATUSES },
      },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: {
        id: true,
        claimNumber: true,
        status: true,
        assignedAdjusterId: true,
        scheduledAppointmentDate: true,
        initialContactDate: true,
        estimateCreatedDate: true,
        estimateSentDate: true,
        lossInspectedDate: true,
        dateOfLoss: true,
        isCatClaim: true,
        contractExecutedDate: true,
        contractSentToInsurerDate: true,
        contractCancelledDate: true,
        certifiedPolicyRequestedDate: true,
        claimReportedDate: true,
        isReopenedClaim: true,
      },
    }),
    prisma.claimTask.findMany({
      where: {
        status: { in: ["OPEN", "IN_PROGRESS"] },
        dueDate: { not: null },
        claim: {
          ...scopeWhere,
          status: { in: OPEN_STATUSES },
        },
      },
      orderBy: { dueDate: "asc" },
      take: 80,
      select: {
        id: true,
        claimId: true,
        title: true,
        description: true,
        status: true,
        dueDate: true,
      },
    }),
    prisma.claimNote.findMany({
      where: { claim: scopeWhere },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        claim: { select: { id: true, claimNumber: true } },
        createdBy: { select: { name: true } },
      },
    }),
    prisma.claim.findMany({
      where: scopeWhere,
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { claimants: { where: { isPrimaryContact: true }, take: 1 } },
    }),
  ]);

  const overdueDates = openClaimsForWork
    .flatMap((c) => {
      const rows: Array<{
        claimId: string;
        claimNumber: string;
        label: string;
        date: string | null;
        status: ClaimStatus;
      }> = [];
      if (!c.assignedAdjusterId) {
        rows.push({
          claimId: c.id,
          claimNumber: c.claimNumber,
          label: "Unassigned file",
          date: null,
          status: c.status,
        });
      }
      if (c.status === "INTAKE") {
        rows.push({
          claimId: c.id,
          claimNumber: c.claimNumber,
          label: "New intake — needs review",
          date: null,
          status: c.status,
        });
      }
      if (!c.initialContactDate) {
        rows.push({
          claimId: c.id,
          claimNumber: c.claimNumber,
          label: "Initial contact not logged",
          date: null,
          status: c.status,
        });
      }
      if (c.scheduledAppointmentDate && c.scheduledAppointmentDate < today) {
        rows.push({
          claimId: c.id,
          claimNumber: c.claimNumber,
          label: "Scheduled appointment overdue",
          date: c.scheduledAppointmentDate.toISOString(),
          status: c.status,
        });
      }
      if (
        c.estimateCreatedDate &&
        !c.estimateSentDate &&
        c.estimateCreatedDate < today
      ) {
        rows.push({
          claimId: c.id,
          claimNumber: c.claimNumber,
          label: "Estimate created — not sent",
          date: c.estimateCreatedDate.toISOString(),
          status: c.status,
        });
      }
      return rows;
    })
    .slice(0, 8);

  const tasksByClaim = new Map<string, typeof openTasks>();
  for (const task of openTasks) {
    const list = tasksByClaim.get(task.claimId) ?? [];
    list.push(task);
    tasksByClaim.set(task.claimId, list);
  }
  const dueReminders = openClaimsForWork
    .flatMap((c) =>
      claimReminders(
        {
          claimNumber: c.claimNumber,
          isCatClaim: c.isCatClaim,
          contractExecutedDate: c.contractExecutedDate?.toISOString() ?? null,
          contractSentToInsurerDate: c.contractSentToInsurerDate?.toISOString() ?? null,
          contractCancelledDate: c.contractCancelledDate?.toISOString() ?? null,
          scheduledAppointmentDate: c.scheduledAppointmentDate?.toISOString() ?? null,
          lossInspectedDate: c.lossInspectedDate?.toISOString() ?? null,
          estimateSentDate: c.estimateSentDate?.toISOString() ?? null,
          certifiedPolicyRequestedDate: c.certifiedPolicyRequestedDate?.toISOString() ?? null,
          dateOfLoss: c.dateOfLoss.toISOString(),
          claimReportedDate: c.claimReportedDate?.toISOString() ?? null,
          isReopenedClaim: c.isReopenedClaim,
          status: c.status,
          tasks: (tasksByClaim.get(c.id) ?? []).map((task) => ({
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            dueDate: task.dueDate?.toISOString() ?? null,
          })),
        },
        today
      )
        .filter((reminder) => !reminder.key.startsWith("task:"))
        .map((reminder) => ({
          claimId: c.id,
          claimNumber: c.claimNumber,
          title: reminder.title,
          detail: reminder.detail,
          dueDate: reminder.dueDate,
          recommended: reminder.tone === "recommended",
          statutory: reminder.tone === "statutory",
        }))
    )
    .sort((a, b) => (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99"))
    .slice(0, 8);

  function fileTitle(claim: {
    propertyAddress?: string;
    claimants: Array<{ firstName: string; lastName: string }>;
  }) {
    const primary = claim.claimants[0];
    return primary
      ? `${primary.firstName} ${primary.lastName}`
      : claim.propertyAddress ?? "Open file";
  }

  const rows: DashboardClaimRow[] = claims.map((c) => {
    const primary = c.claimants[0];
    return {
      id: c.id,
      claimNumber: c.claimNumber,
      insurerClaimNumber: c.insurerClaimNumber,
      status: c.status,
      lossType: c.lossType,
      dateOfLoss: c.dateOfLoss.toISOString(),
      estimatedValue: c.estimatedValue?.toString() ?? null,
      updatedAt: c.updatedAt.toISOString(),
      createdAt: c.createdAt.toISOString(),
      primaryClaimant: primary
        ? `${primary.firstName} ${primary.lastName}`
        : "—",
      adjusterName: c.assignedAdjuster?.name ?? null,
      assignedAdjusterId: c.assignedAdjusterId,
    };
  });

  // Name lives on Claimant, so this sort orders the current page only.
  if (sort === "claimant") {
    rows.sort((a, b) => {
      const cmp = a.primaryClaimant.localeCompare(b.primaryClaimant);
      return dir === "asc" ? cmp : -cmp;
    });
  }
  if (sort === "daysOpen") {
    rows.sort((a, b) => {
      const da = new Date(a.createdAt).getTime();
      const db = new Date(b.createdAt).getTime();
      return dir === "asc" ? da - db : db - da;
    });
  }

  const byStatus: Partial<Record<ClaimStatus, number>> = {};
  for (const g of statusGroups) {
    byStatus[g.status] = g._count._all;
  }

  return (
    <div className="space-y-8">
      <DashboardClient
        claims={rows}
        page={requestedPage}
        pageSize={PAGE_SIZE}
        total={claimTotal}
        summary={{
          openCount: openAgg._count._all,
          byStatus,
          pipelineValue: Number(openAgg._sum.estimatedValue ?? 0),
        }}
        adjusters={adjusters}
        canEditClaims={canEdit(session.user.role)}
        canManage={session.user.role === "ADMIN"}
        role={session.user.role}
        currentUserId={session.user.id}
      />
      <DashboardMyWork
        assigned={assignedClaims.map((c) => ({
          id: c.id,
          claimNumber: c.claimNumber,
          status: c.status,
          title: fileTitle(c),
          hint: `Updated ${c.updatedAt.toISOString().slice(0, 10)}`,
        }))}
        tasks={myTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          dueDate: t.dueDate?.toISOString() ?? null,
          claimId: t.claim.id,
          claimNumber: t.claim.claimNumber,
        }))}
        overdueDates={overdueDates}
        due={dueReminders}
        notes={recentNotes.map((n) => ({
          id: n.id,
          body: n.body,
          createdAt: n.createdAt.toISOString(),
          claimId: n.claim.id,
          claimNumber: n.claim.claimNumber,
          authorName: n.createdBy.name,
        }))}
        recent={recentClaims.map((c) => ({
          id: c.id,
          claimNumber: c.claimNumber,
          status: c.status,
          title: fileTitle(c),
          hint: `Updated ${c.updatedAt.toISOString().slice(0, 10)}`,
        }))}
      />
    </div>
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardData searchParams={searchParams} />
    </Suspense>
  );
}
