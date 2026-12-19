"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import type { ClaimStatus, AdjusterRole } from "@prisma/client";
import { STATUS_LABELS, LOSS_TYPE_LABELS } from "@/lib/claims/labels";
import { canEdit } from "@/lib/auth-client";
import { formatCurrency, formatFeePercent, projectedContingencyFee } from "@/lib/utils";
import {
  changeClaimStatusAction,
  archiveClaimAction,
  deleteClaimAction,
} from "@/lib/actions/claims";
import type {
  ClaimDetailData,
  AdjusterOption,
} from "@/components/claims/claim-detail-types";
import { OverviewTab } from "@/components/claims/tabs/overview-tab";

function tabFallback() {
  return <div className="h-40 animate-pulse rounded-2xl border border-brand-gold/15" />;
}

const CoverageStrategyTab = dynamic(
  () => import("@/components/claims/tabs/coverage-strategy-tab").then((m) => m.CoverageStrategyTab),
  { loading: tabFallback }
);
const ContactsTab = dynamic(
  () => import("@/components/claims/tabs/contacts-tab").then((m) => m.ContactsTab),
  { loading: tabFallback }
);
const TasksTab = dynamic(
  () => import("@/components/claims/tabs/tasks-tab").then((m) => m.TasksTab),
  { loading: tabFallback }
);
const ActivityTab = dynamic(
  () => import("@/components/claims/tabs/activity-tab").then((m) => m.ActivityTab),
  { loading: tabFallback }
);
const DemandSettlementTab = dynamic(
  () => import("@/components/claims/tabs/demand-settlement-tab").then((m) => m.DemandSettlementTab),
  { loading: tabFallback }
);
const EmailsTab = dynamic(
  () => import("@/components/claims/tabs/emails-tab").then((m) => m.EmailsTab),
  { loading: tabFallback }
);
const DatesTab = dynamic(
  () => import("@/components/claims/tabs/dates-tab").then((m) => m.DatesTab),
  { loading: tabFallback }
);
const ReportsTab = dynamic(
  () => import("@/components/claims/tabs/reports-tab").then((m) => m.ReportsTab),
  { loading: tabFallback }
);
const ContentsTab = dynamic(
  () => import("@/components/claims/tabs/contents-tab").then((m) => m.ContentsTab),
  { loading: tabFallback }
);
const EstimateTab = dynamic(
  () => import("@/components/claims/tabs/estimate-tab").then((m) => m.EstimateTab),
  { loading: tabFallback }
);
const DocumentsVaultClient = dynamic(
  () => import("@/components/claims/documents-vault-client").then((m) => m.DocumentsVaultClient),
  { loading: tabFallback }
);
import { NextDocumentCard } from "@/components/claims/next-document-card";
import { ClaimReminders } from "@/components/claims/claim-reminders";
import { claimReminders } from "@/lib/claims/reminders";
import { StatusBadge } from "@/components/claims/status-badge";
import { GoogleMapsButton } from "@/components/claims/google-maps-button";
import { ClaimField } from "@/components/claims/claim-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ErrorBanner } from "@/components/ui/error-banner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type { ClaimDetailData } from "@/components/claims/claim-detail-types";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "strategy", label: "Coverage Strategy" },
  { id: "contents", label: "Contents" },
  { id: "estimate", label: "Estimate" },
  { id: "reports", label: "Reports" },
  { id: "contacts", label: "Contacts / People" },
  { id: "tasks", label: "Tasks" },
  { id: "documents", label: "Documents Vault" },
  { id: "activity", label: "Activity" },
  { id: "demand", label: "Demand / Settlement" },
  { id: "emails", label: "Email" },
  { id: "dates", label: "Dates" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function isTabId(value: string | null): value is TabId {
  return TABS.some((t) => t.id === value);
}

type Props = {
  claim: ClaimDetailData;
  adjusters: AdjusterOption[];
  role: AdjusterRole;
  initialTab?: string;
  letterUrl: string;
  remindersAt: string;
};

export function ClaimDetailClient({
  claim,
  adjusters,
  role,
  initialTab,
  letterUrl,
  remindersAt,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const editable = canEdit(role);
  const canDelete = role === "ADMIN";

  const tabFromUrl = searchParams.get("tab");
  const normalizedTab =
    tabFromUrl === "payments" ? "demand" : tabFromUrl;
  const activeTab: TabId = isTabId(normalizedTab)
    ? normalizedTab
    : isTabId(initialTab ?? null)
      ? (initialTab as TabId)
      : "overview";

  const [error, setError] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<ClaimStatus>(claim.status);
  const [statusNote, setStatusNote] = useState("");

  const primary =
    claim.claimants.find((c) => c.isPrimaryContact) ?? claim.claimants[0];
  const insuredName = primary
    ? `${primary.firstName} ${primary.lastName}`.trim()
    : "—";

  const fee = projectedContingencyFee({
    percent: claim.contingencyFeePercent,
    settlementAmount: claim.settlementAmount,
    demandAmount: claim.demandAmount,
    estimatedValue: claim.estimatedValue,
  });
  const feeHint =
    fee.basis === "settlement"
      ? "on settlement"
      : fee.basis === "demand"
        ? "on demand"
        : fee.basis === "estimate"
          ? "on estimate"
          : "Add settlement, demand, or estimate to see dollars";

  const workspace = { claim, adjusters, role, editable };
  const reminders = claimReminders(
    {
      claimNumber: claim.claimNumber,
      isCatClaim: claim.isCatClaim,
      contractExecutedDate: claim.compliance.contractExecutedDate,
      contractSentToInsurerDate: claim.compliance.contractSentToInsurerDate,
      contractCancelledDate: claim.compliance.contractCancelledDate,
      scheduledAppointmentDate: claim.scheduledAppointmentDate,
      lossInspectedDate: claim.lossInspectedDate,
      estimateSentDate: claim.estimateSentDate,
      certifiedPolicyRequestedDate: claim.reportDetails.certifiedPolicyRequestedDate,
      dateOfLoss: claim.dateOfLoss,
      claimReportedDate: claim.compliance.claimReportedDate,
      isReopenedClaim: claim.compliance.isReopenedClaim,
      status: claim.status,
      tasks: claim.tasks,
    },
    new Date(remindersAt)
  );

  function setTab(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  async function submitStatus() {
    setError("");
    const result = await changeClaimStatusAction(claim.id, {
      newStatus,
      note: statusNote,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Status change logged");
    setStatusOpen(false);
    setStatusNote("");
    router.refresh();
  }

  async function archive() {
    if (!confirm("Archive this file? Related records will be retained.")) return;
    const result = await archiveClaimAction(claim.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("File archived — record sealed");
    router.push("/dashboard");
  }

  async function removeFile() {
    if (
      !confirm(
        `Permanently delete ${claim.claimNumber}? Related records will be removed. This cannot be undone.`
      )
    ) {
      return;
    }
    const result = await deleteClaimAction(claim.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("File deleted");
    router.push("/dashboard");
  }

  return (
    <div className="min-w-0 space-y-6">
      {error ? (
        <ErrorBanner message={error} onDismiss={() => setError("")} />
      ) : null}

      {/* Hero */}
      <div className="border-b border-brand-white/10 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 font-serif">
            <p className="font-serif text-[10px] font-bold uppercase tracking-[0.2em] text-brand-slate">
              Secure Record
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <p className="font-serif text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
                  BL Claim #
                </p>
                <h1 className="font-serif text-lg tracking-wide text-brand-gold">
                  {claim.claimNumber}
                </h1>
              </div>
              <div>
                <p className="font-serif text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
                  NI Claim #
                </p>
                <p className="font-serif text-lg tracking-wide text-brand-white">
                  {claim.insurerClaimNumber || "—"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 pb-0.5">
                <StatusBadge status={claim.status} className="font-serif" />
                {claim.isCatClaim ? (
                  <Badge className="border-brand-white/10 font-serif text-brand-slate">
                    CAT
                  </Badge>
                ) : null}
                {claim.isArchived ? (
                  <Badge className="border-denied/50 bg-denied-muted font-serif text-denied-soft">
                    Archived
                  </Badge>
                ) : null}
                {claim.sourceProduct === "BLACKGATE" && claim.sourceIntakeNumber ? (
                  <Badge className="border-brand-gold/40 font-serif text-brand-gold">
                    BLACKGATE · {claim.sourceIntakeNumber}
                  </Badge>
                ) : null}
              </div>
            </div>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <HeroMeta label="Insured" value={insuredName} />
              <HeroMeta
                label="Date of Loss"
                value={format(new Date(claim.dateOfLoss), "MMM d, yyyy")}
              />
              <HeroMeta label="Insurer" value={claim.carrierName || "—"} />
              <HeroMeta label="Policy #" value={claim.policyNumber || "—"} />
            </dl>

            <dl className="mt-4 space-y-2">
              <HeroMeta
                label="Loss Type"
                value={LOSS_TYPE_LABELS[claim.lossType]}
              />
              <HeroMeta
                label="Risk Address"
                value={claim.propertyAddress}
              />
              <HeroMeta
                label="Adjuster Assigned"
                value={
                  adjusters.find((a) => a.id === claim.assignedAdjusterId)
                    ?.name ?? "Unassigned"
                }
              />
              <HeroMeta
                label="Fee"
                value={
                  fee.dollars !== null
                    ? `${formatFeePercent(claim.contingencyFeePercent)} · ${formatCurrency(fee.dollars)}`
                    : formatFeePercent(claim.contingencyFeePercent)
                }
                hint={feeHint}
              />
            </dl>
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            <GoogleMapsButton
              address={claim.propertyAddress}
              zipCode={claim.zipCode}
              className="w-full sm:w-auto"
            />
            <Button asChild size="sm" variant="outline" className="w-full sm:w-auto">
              <Link href={`/claims/${claim.id}/print`} target="_blank">
                Print sheet
              </Link>
            </Button>
            {editable && !claim.isArchived ? (
              <>
                <Button
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => setStatusOpen(true)}
                >
                  Change Status
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="w-full sm:w-auto"
                  onClick={archive}
                >
                  Archive
                </Button>
              </>
            ) : null}
            {canDelete ? (
              <Button
                size="sm"
                variant="destructive"
                className="w-full sm:w-auto"
                onClick={removeFile}
              >
                Delete
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {claim.sourceProduct === "BLACKGATE" && claim.sourceIntakeId ? (
        <div className="border border-brand-gold/15 px-4 py-3 rounded-2xl">
          <p className="eyebrow">BLACKGATE</p>
          <p className="mt-2 text-sm text-brand-white/80">
            Opened from intake {claim.sourceIntakeNumber ?? claim.sourceIntakeId}.
            Documents collected at the gate are filed in this vault.
          </p>
        </div>
      ) : null}

      <ClaimReminders reminders={reminders} now={remindersAt} />

      <NextDocumentCard
        claimId={claim.id}
        claimNumber={claim.claimNumber}
        letterUrl={letterUrl}
      />

      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <OverviewTab {...workspace} />
        </TabsContent>
        <TabsContent value="strategy">
          <CoverageStrategyTab {...workspace} />
        </TabsContent>
        <TabsContent value="contents">
          <ContentsTab claimId={claim.id} editable={editable && !claim.isArchived} />
        </TabsContent>
        <TabsContent value="estimate">
          <EstimateTab {...workspace} editable={editable && !claim.isArchived} />
        </TabsContent>
        <TabsContent value="reports">
          <ReportsTab {...workspace} letterUrl={letterUrl} />
        </TabsContent>
        <TabsContent value="contacts">
          <ContactsTab {...workspace} />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab {...workspace} />
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsVaultClient
            claimId={claim.id}
            claimNumber={claim.claimNumber}
            documents={claim.documents}
            role={role}
            embedded
          />
        </TabsContent>
        <TabsContent value="activity">
          <ActivityTab {...workspace} />
        </TabsContent>
        <TabsContent value="demand">
          <DemandSettlementTab {...workspace} />
        </TabsContent>
        <TabsContent value="emails">
          <EmailsTab {...workspace} />
        </TabsContent>
        <TabsContent value="dates">
          <DatesTab {...workspace} />
        </TabsContent>
      </Tabs>

      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <p className="eyebrow">Claim Status</p>
            <DialogTitle>Change Status</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <ClaimField label="New Status">
              <Select
                value={newStatus}
                onValueChange={(v) => setNewStatus(v as ClaimStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ClaimField>
            <ClaimField label="Note (required)">
              <Textarea
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Reason for status change"
              />
            </ClaimField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitStatus}>Log Change</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function HeroMeta({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div>
      <dt className="font-serif text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
        {label}
      </dt>
      <dd className="mt-1 font-serif text-base text-brand-white">{value}</dd>
      {hint ? (
        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-brand-slate">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
