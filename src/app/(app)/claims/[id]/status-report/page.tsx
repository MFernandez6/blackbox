import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import {
  LOSS_TYPE_LABELS,
  STATUS_LABELS,
  POLICY_LINE_LABELS,
  PAYMENT_TYPE_LABELS,
  CONTACT_KIND_LABELS,
  DOC_TYPE_LABELS,
} from "@/lib/claims/labels";
import { coerceSettlementEstimate } from "@/lib/claims/settlement-estimate";
import { parseLimitsJson } from "@/lib/policy-extraction";
import { formatCurrency } from "@/lib/utils";
import { ClaimPrintActions } from "@/components/claims/claim-print-actions";

export const dynamic = "force-dynamic";

function day(value: Date | null | undefined): string {
  if (!value) return "—";
  const [year, month, date] = value.toISOString().slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function yesNo(value: boolean | null | undefined): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "—";
}

export default async function StatusReportPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const claim = await prisma.claim.findUnique({
    where: { id: params.id },
    include: {
      claimants: { orderBy: { isPrimaryContact: "desc" } },
      assignedAdjuster: { select: { name: true } },
      policies: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] },
      payments: { orderBy: { date: "desc" } },
      contacts: { orderBy: { createdAt: "desc" } },
      tasks: { where: { status: { in: ["OPEN", "IN_PROGRESS"] } }, orderBy: { dueDate: "asc" } },
      notes: { orderBy: { createdAt: "desc" }, take: 12 },
      contentsItems: { where: { confirmed: true }, orderBy: [{ room: "asc" }, { createdAt: "asc" }] },
      documents: { orderBy: { uploadedAt: "desc" }, select: { id: true, fileName: true, docType: true } },
    },
  });
  if (!claim) notFound();
  if (session.user.role === "ADJUSTER" && claim.assignedAdjusterId !== session.user.id) {
    redirect("/dashboard");
  }

  const estimate = coerceSettlementEstimate(claim.settlementEstimate);
  const insured = claim.claimants.map((c) => `${c.firstName} ${c.lastName}`.trim()).join(" & ");
  const paid = claim.payments
    .filter((p) => p.type !== "FEE")
    .reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <ClaimPrintActions
      claimNumber={claim.claimNumber}
      eyebrow="Status Report"
      hint="This report uses the file as it stands today. It is not the final summary report"
      backHref={`/claims/${claim.id}?tab=reports`}
    >
      <header className="border-b border-brand-white/10 pb-4">
        <p className="eyebrow">Status Report</p>
        <h1 className="mt-2 font-serif text-2xl text-brand-gold">{claim.claimNumber}</h1>
        <p className="mt-2 text-sm text-brand-slate">
          Information on file as of {todayLabel()}. Prepared for the named insured.
        </p>
      </header>

      <section>
        <p className="eyebrow mb-3">File</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Insured" value={insured || "—"} />
          <Field label="Status" value={STATUS_LABELS[claim.status]} />
          <Field label="Loss" value={LOSS_TYPE_LABELS[claim.lossType]} />
          <Field label="Date of loss" value={day(claim.dateOfLoss)} />
          <Field label="Property" value={`${claim.propertyAddress} ${claim.zipCode}`.trim()} />
          <Field label="County" value={claim.county} />
          <Field label="Carrier" value={claim.carrierName || "—"} />
          <Field label="Policy" value={claim.policyNumber || "—"} />
          <Field label="Carrier claim" value={claim.insurerClaimNumber || "—"} />
          <Field label="Assigned" value={claim.assignedAdjuster?.name ?? "Unassigned"} />
        </dl>
        {claim.lossDescription ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.lossDescription}</p>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">Settlement range</p>
        {estimate ? (
          <div className="space-y-2 text-sm text-brand-white/90">
            <p>
              Low {formatCurrency(estimate.range.low)} · Likely {formatCurrency(estimate.range.likely)} · High{" "}
              {formatCurrency(estimate.range.high)}
            </p>
            {estimate.basis ? <p>{estimate.basis}</p> : null}
            {estimate.generatedAt ? (
              <p className="text-brand-slate">Range generated {estimate.generatedAt.slice(0, 10)}.</p>
            ) : null}
            <p className="text-brand-slate">
              This range is the settlement estimate on the file. It is not a settlement offer.
            </p>
          </div>
        ) : (
          <p className="text-sm text-brand-slate">
            No settlement range has been generated on this file yet.
          </p>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Inspection facts on file</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Dwelling" value={claim.dwellingType || "—"} />
          <Field label="Stories" value={claim.stories != null ? String(claim.stories) : "—"} />
          <Field label="Construction" value={claim.constructionType || "—"} />
          <Field label="Roof" value={claim.roofCovering || "—"} />
          <Field label="Year built" value={claim.yearBuilt != null ? String(claim.yearBuilt) : "—"} />
          <Field label="Occupancy" value={claim.occupancy || "—"} />
          <Field label="Origin of loss" value={claim.originOfLoss || "—"} />
          <Field label="Inspection attendees" value={claim.inspectionAttendees || "—"} />
          <Field label="Mold observed" value={yesNo(claim.moldObserved)} />
          <Field label="Contents damaged" value={yesNo(claim.contentsDamaged)} />
          <Field label="Home habitable" value={yesNo(claim.homeHabitable)} />
          <Field label="Mitigation company" value={claim.mitigationCompany || "—"} />
        </dl>
        {claim.mitigationServices ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.mitigationServices}</p>
        ) : null}
        {claim.aleDetails ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.aleDetails}</p>
        ) : null}
        {claim.priorLosses ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.priorLosses}</p>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">Coverage on file</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Coverage A" value={formatCurrency(claim.coverageALimit?.toString())} />
          <Field label="Coverage B" value={formatCurrency(claim.coverageBLimit?.toString())} />
          <Field label="Coverage C" value={formatCurrency(claim.coverageCLimit?.toString())} />
          <Field label="Coverage D" value={formatCurrency(claim.coverageDLimit?.toString())} />
        </dl>
        {claim.policyExclusions ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.policyExclusions}</p>
        ) : null}
        {claim.policyEndorsements ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.policyEndorsements}</p>
        ) : null}
        {claim.coverageAnalysis ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.coverageAnalysis}</p>
        ) : null}
        {claim.policies.map((policy) => (
          <div key={policy.id} className="mt-3 text-sm text-brand-white/90">
            <p>
              {policy.label || POLICY_LINE_LABELS[policy.line]}
              {policy.carrierName ? ` · ${policy.carrierName}` : ""}
            </p>
            {parseLimitsJson(policy.limits)
              .filter((limit) => limit.amount !== null)
              .map((limit) => (
                <p key={`${policy.id}-${limit.key}`} className="text-brand-slate">
                  {limit.label}: {formatCurrency(String(limit.amount))}
                </p>
              ))}
            {policy.analysis ? <p className="mt-1 whitespace-pre-wrap">{policy.analysis}</p> : null}
          </div>
        ))}
      </section>

      <section>
        <p className="eyebrow mb-3">Figures on file</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Estimated value" value={formatCurrency(claim.estimatedValue?.toString())} />
          <Field label="RCV" value={formatCurrency(claim.rcvAmount?.toString())} />
          <Field label="ACV" value={formatCurrency(claim.acvAmount?.toString())} />
          <Field label="Demand" value={formatCurrency(claim.demandAmount?.toString())} />
          <Field label="Demand sent" value={day(claim.demandSentDate)} />
          <Field label="Settlement" value={formatCurrency(claim.settlementAmount?.toString())} />
          <Field label="Carrier payments logged" value={formatCurrency(paid)} />
        </dl>
        {claim.settlementNotes ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{claim.settlementNotes}</p>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">Progress</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Initial contact" value={day(claim.initialContactDate)} />
          <Field label="Appointment" value={day(claim.scheduledAppointmentDate)} />
          <Field label="Inspection" value={day(claim.lossInspectedDate)} />
          <Field label="Estimate created" value={day(claim.estimateCreatedDate)} />
          <Field label="Estimate sent" value={day(claim.estimateSentDate)} />
          <Field label="Open tasks" value={String(claim.tasks.length)} />
        </dl>
        {claim.tasks.length ? (
          <ul className="mt-3 space-y-1 text-sm text-brand-white/90">
            {claim.tasks.map((task) => (
              <li key={task.id}>
                {task.title}
                {task.dueDate ? ` · due ${day(task.dueDate)}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">Contacts on file</p>
        {claim.contacts.length === 0 ? (
          <p className="text-sm text-brand-slate">No contacts added yet.</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.contacts.map((contact) => (
              <li key={contact.id}>
                {contact.name}
                {contact.company ? ` · ${contact.company}` : ""} · {CONTACT_KIND_LABELS[contact.kind]}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Contents confirmed</p>
        {claim.contentsItems.length === 0 ? (
          <p className="text-sm text-brand-slate">No confirmed contents lines yet.</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.contentsItems.map((item) => (
              <li key={item.id}>
                {item.room}: {item.quantity} × {item.itemName}
                {item.confirmedUnitCost ? ` · ${formatCurrency(item.confirmedUnitCost.toString())}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Payments logged</p>
        {claim.payments.length === 0 ? (
          <p className="text-sm text-brand-slate">No payments recorded yet.</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.payments.map((payment) => (
              <li key={payment.id}>
                {day(payment.date)} · {PAYMENT_TYPE_LABELS[payment.type]} ·{" "}
                {formatCurrency(payment.amount.toString())}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Recent file notes</p>
        {claim.notes.length === 0 ? (
          <p className="text-sm text-brand-slate">No notes on the file yet.</p>
        ) : (
          <ul className="space-y-2 text-sm text-brand-white/90">
            {claim.notes.map((note) => (
              <li key={note.id} className="whitespace-pre-wrap">
                {note.body}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Documents on file</p>
        {claim.documents.length === 0 ? (
          <p className="text-sm text-brand-slate">No documents lodged yet.</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.documents.map((doc) => (
              <li key={doc.id}>
                {doc.fileName} · {DOC_TYPE_LABELS[doc.docType]}
              </li>
            ))}
          </ul>
        )}
      </section>
    </ClaimPrintActions>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-sans text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">{label}</dt>
      <dd className="text-sm text-brand-white/90">{value}</dd>
    </div>
  );
}
