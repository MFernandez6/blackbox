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
import {
  CONTACT_KIND_LABELS_ES,
  DOC_TYPE_LABELS_ES,
  LOSS_TYPE_LABELS_ES,
  parseReportLang,
  PAYMENT_TYPE_LABELS_ES,
  POLICY_LINE_LABELS_ES,
  STATUS_LABELS_ES,
  STATUS_REPORT_COPY,
} from "@/lib/reports/report-language";
import { translateReportParts } from "@/lib/ai/translate-report";
import { buildCoverageStrategy, STANCE_LABEL } from "@/lib/claims/coverage-strategy";
import type { ClaimPolicyDetail } from "@/components/claims/claim-detail-types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function day(value: Date | null | undefined, lang: "en" | "es"): string {
  if (!value) return "—";
  const [year, month, date] = value.toISOString().slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(lang === "es" ? "es-419" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function todayLabel(lang: "en" | "es"): string {
  return new Date().toLocaleDateString(lang === "es" ? "es-419" : "en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default async function StatusReportPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { lang?: string };
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const lang = parseReportLang(searchParams.lang);
  const copy = STATUS_REPORT_COPY[lang];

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

  const policies: ClaimPolicyDetail[] = claim.policies.map((policy) => ({
    id: policy.id,
    line: policy.line,
    label: policy.label,
    policyNumber: policy.policyNumber,
    carrierName: policy.carrierName,
    namedInsured: policy.namedInsured,
    effectiveDate: policy.effectiveDate?.toISOString() ?? null,
    expirationDate: policy.expirationDate?.toISOString() ?? null,
    limits: parseLimitsJson(policy.limits),
    deductibleNotes: policy.deductibleNotes,
    exclusions: policy.exclusions,
    endorsements: policy.endorsements,
    analysis: policy.analysis,
    premium: policy.premium?.toString() ?? null,
    documentId: policy.documentId,
    parsedAt: policy.parsedAt?.toISOString() ?? null,
    isPrimary: policy.isPrimary,
  }));

  const strategy = buildCoverageStrategy(
    {
      lossType: claim.lossType,
      lossDescription: claim.lossDescription,
      carrierName: claim.carrierName,
      policyNumber: claim.policyNumber,
      coverageALimit: claim.coverageALimit?.toString() ?? null,
      coverageBLimit: claim.coverageBLimit?.toString() ?? null,
      coverageCLimit: claim.coverageCLimit?.toString() ?? null,
      coverageDLimit: claim.coverageDLimit?.toString() ?? null,
      policyExclusions: claim.policyExclusions,
      policyEndorsements: claim.policyEndorsements,
      coverageAnalysis: claim.coverageAnalysis,
      policyParsedAt: claim.policyParsedAt?.toISOString() ?? null,
      policies,
    },
    true
  );

  const analysisText = [
    claim.coverageAnalysis,
    ...claim.policies.map((policy) => policy.analysis).filter(Boolean),
  ]
    .filter(Boolean)
    .join("\n\n");

  let lossDescription = claim.lossDescription;
  let coverageAnalysis = analysisText;
  let settlementBasis = estimate?.basis ?? "";
  let settlementPoints = estimate?.negotiationPoints.join("\n") ?? "";
  let settlementCaveats = estimate?.caveats.join("\n") ?? "";
  let strategyText = strategy.plays
    .map((play) => `${play.coverage}: ${play.title} · ${STANCE_LABEL[play.stance]}. ${play.summary}`)
    .join("\n");
  let strategyAside = strategy.aside ?? "";
  let notesText = claim.notes.map((note) => note.body).join("\n\n");
  let exclusions = claim.policyExclusions ?? "";
  let endorsements = claim.policyEndorsements ?? "";
  let dwellingType = claim.dwellingType ?? "";
  let constructionType = claim.constructionType ?? "";
  let roofCovering = claim.roofCovering ?? "";
  let occupancy = claim.occupancy ?? "";
  let originOfLoss = claim.originOfLoss ?? "";
  let inspectionAttendees = claim.inspectionAttendees ?? "";
  let taskText = claim.tasks.map((task) => task.title).join("\n");

  let translationFailed = false;
  if (lang === "es") {
    const translated = await translateReportParts({
      lossDescription: lossDescription ?? "",
      coverageAnalysis,
      settlementBasis,
      settlementPoints,
      settlementCaveats,
      strategyText,
      strategyAside,
      notesText,
      exclusions,
      endorsements,
      dwellingType,
      constructionType,
      roofCovering,
      occupancy,
      originOfLoss,
      inspectionAttendees,
      taskText,
    });
    translationFailed = !translated.ok;
    lossDescription = translated.values.lossDescription || lossDescription;
    coverageAnalysis = translated.values.coverageAnalysis || coverageAnalysis;
    settlementBasis = translated.values.settlementBasis || settlementBasis;
    settlementPoints = translated.values.settlementPoints || settlementPoints;
    settlementCaveats = translated.values.settlementCaveats || settlementCaveats;
    strategyText = translated.values.strategyText || strategyText;
    strategyAside = translated.values.strategyAside || strategyAside;
    notesText = translated.values.notesText || notesText;
    exclusions = translated.values.exclusions || exclusions;
    endorsements = translated.values.endorsements || endorsements;
    dwellingType = translated.values.dwellingType || dwellingType;
    constructionType = translated.values.constructionType || constructionType;
    roofCovering = translated.values.roofCovering || roofCovering;
    occupancy = translated.values.occupancy || occupancy;
    originOfLoss = translated.values.originOfLoss || originOfLoss;
    inspectionAttendees = translated.values.inspectionAttendees || inspectionAttendees;
    taskText = translated.values.taskText || taskText;
  }

  const statusLabel = lang === "es" ? STATUS_LABELS_ES[claim.status] : STATUS_LABELS[claim.status];
  const lossLabel = lang === "es" ? LOSS_TYPE_LABELS_ES[claim.lossType] : LOSS_TYPE_LABELS[claim.lossType];
  const translatedTasks = lang === "es" ? taskText.split("\n") : claim.tasks.map((task) => task.title);

  const yesNo = (value: boolean | null | undefined) =>
    value === true ? copy.yes : value === false ? copy.no : "—";

  const confidence =
    estimate?.confidence === "HIGH"
      ? lang === "es"
        ? "Alta"
        : "High"
      : estimate?.confidence === "MEDIUM"
        ? lang === "es"
          ? "Media"
          : "Medium"
        : estimate
          ? lang === "es"
            ? "Baja"
            : "Low"
          : null;

  return (
    <ClaimPrintActions
      claimNumber={claim.claimNumber}
      eyebrow={copy.eyebrow}
      hint={copy.hint}
      backHref={`/claims/${claim.id}?tab=reports`}
      lang={lang}
      languageHrefs={{
        en: `/claims/${claim.id}/status-report`,
        es: `/claims/${claim.id}/status-report?lang=es`,
      }}
    >
      {translationFailed ? (
        <p className="no-print rounded-2xl border border-brand-gold/20 px-4 py-3 text-sm text-brand-slate">
          No se pudo completar la traducción al español. El texto del expediente se muestra en inglés.
        </p>
      ) : null}
      <div className="border-b border-brand-white/10 pb-4">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h1 className="mt-2 font-serif text-2xl text-brand-gold">{claim.claimNumber}</h1>
        <p className="mt-2 text-sm text-brand-slate">
          {copy.asOf} {todayLabel(lang)}. {copy.prepared}
        </p>
      </div>

      <section>
        <p className="eyebrow mb-3">{copy.file}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label={copy.insured} value={insured || "—"} />
          <Field label={copy.status} value={statusLabel} />
          <Field label={copy.loss} value={lossLabel} />
          <Field label={copy.dateOfLoss} value={day(claim.dateOfLoss, lang)} />
          <Field label={copy.property} value={`${claim.propertyAddress} ${claim.zipCode}`.trim()} />
          <Field label={copy.county} value={claim.county} />
          <Field label={copy.carrier} value={claim.carrierName || "—"} />
          <Field label={copy.policy} value={claim.policyNumber || "—"} />
          <Field label={copy.carrierClaim} value={claim.insurerClaimNumber || "—"} />
          <Field label={copy.assigned} value={claim.assignedAdjuster?.name ?? copy.unassigned} />
        </dl>
        {lossDescription ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-brand-white/90">{lossDescription}</p>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.coverageAnalysis}</p>
        {coverageAnalysis ? (
          <p className="whitespace-pre-wrap text-sm text-brand-white/90">{coverageAnalysis}</p>
        ) : (
          <p className="text-sm text-brand-slate">{copy.noCoverageAnalysis}</p>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.determination}</p>
        <div className="space-y-4 text-sm text-brand-white/90">
          <div>
            <p className="font-sans text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
              {copy.policyDetermination}
            </p>
            {coverageAnalysis ? (
              <p className="mt-2 whitespace-pre-wrap">{coverageAnalysis}</p>
            ) : (
              <p className="mt-2 text-brand-slate">{copy.noPolicyDetermination}</p>
            )}
            {exclusions ? (
              <p className="mt-2 whitespace-pre-wrap">
                {copy.exclusions}: {exclusions}
              </p>
            ) : null}
            {endorsements ? (
              <p className="mt-2 whitespace-pre-wrap">
                {copy.endorsements}: {endorsements}
              </p>
            ) : null}
          </div>
          <div>
            <p className="font-sans text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
              {copy.settlementDetermination}
            </p>
            {estimate ? (
              <div className="mt-2 space-y-2">
                <p>
                  {copy.low} {formatCurrency(estimate.range.low)} · {copy.likely}{" "}
                  {formatCurrency(estimate.range.likely)} · {copy.high} {formatCurrency(estimate.range.high)}
                </p>
                {settlementBasis ? <p>{settlementBasis}</p> : null}
                {settlementPoints ? <p className="whitespace-pre-wrap">{settlementPoints}</p> : null}
                {settlementCaveats ? <p className="whitespace-pre-wrap text-brand-slate">{settlementCaveats}</p> : null}
              </div>
            ) : (
              <p className="mt-2 text-brand-slate">{copy.noRange}</p>
            )}
          </div>
          <div>
            <p className="font-sans text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
              {copy.likelihood}
            </p>
            {confidence ? (
              <div className="mt-2 space-y-2">
                <p>
                  {copy.likelihoodLead}: {confidence}.
                </p>
                {settlementBasis ? <p>{settlementBasis}</p> : null}
                {settlementCaveats ? <p className="whitespace-pre-wrap">{settlementCaveats}</p> : null}
              </div>
            ) : (
              <p className="mt-2 text-brand-slate">{copy.noLikelihood}</p>
            )}
          </div>
          <div>
            <p className="font-sans text-[9px] font-bold uppercase tracking-[0.2em] text-brand-slate">
              {copy.strategy}
            </p>
            {lang === "es" ? (
              <p className="mt-2 whitespace-pre-wrap">{strategyText}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {strategy.plays.map((play) => (
                  <li key={play.id}>
                    {play.coverage}: {play.title} · {STANCE_LABEL[play.stance]}. {play.summary}
                  </li>
                ))}
              </ul>
            )}
            {strategyAside ? <p className="mt-2">{strategyAside}</p> : null}
          </div>
        </div>
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.settlement}</p>
        {estimate ? (
          <div className="space-y-2 text-sm text-brand-white/90">
            <p>
              {copy.low} {formatCurrency(estimate.range.low)} · {copy.likely}{" "}
              {formatCurrency(estimate.range.likely)} · {copy.high} {formatCurrency(estimate.range.high)}
            </p>
            {settlementBasis ? <p>{settlementBasis}</p> : null}
            {estimate.generatedAt ? (
              <p className="text-brand-slate">
                {copy.rangeGenerated} {estimate.generatedAt.slice(0, 10)}.
              </p>
            ) : null}
            <p className="text-brand-slate">{copy.rangeNote}</p>
          </div>
        ) : (
          <p className="text-sm text-brand-slate">{copy.noRange}</p>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.inspection}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label={copy.dwelling} value={dwellingType || "—"} />
          <Field label={copy.stories} value={claim.stories != null ? String(claim.stories) : "—"} />
          <Field label={copy.construction} value={constructionType || "—"} />
          <Field label={copy.roof} value={roofCovering || "—"} />
          <Field label={copy.yearBuilt} value={claim.yearBuilt != null ? String(claim.yearBuilt) : "—"} />
          <Field label={copy.occupancy} value={occupancy || "—"} />
          <Field label={copy.origin} value={originOfLoss || "—"} />
          <Field label={copy.attendees} value={inspectionAttendees || "—"} />
          <Field label={copy.mold} value={yesNo(claim.moldObserved)} />
          <Field label={copy.contentsDamaged} value={yesNo(claim.contentsDamaged)} />
          <Field label={copy.habitable} value={yesNo(claim.homeHabitable)} />
          <Field label={copy.mitigation} value={claim.mitigationCompany || "—"} />
        </dl>
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.coverage}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Field label={copy.coverageA} value={formatCurrency(claim.coverageALimit?.toString())} />
          <Field label={copy.coverageB} value={formatCurrency(claim.coverageBLimit?.toString())} />
          <Field label={copy.coverageC} value={formatCurrency(claim.coverageCLimit?.toString())} />
          <Field label={copy.coverageD} value={formatCurrency(claim.coverageDLimit?.toString())} />
        </dl>
        {claim.policies.map((policy) => (
          <div key={policy.id} className="mt-3 text-sm text-brand-white/90">
            <p>
              {policy.label ||
                (lang === "es" ? POLICY_LINE_LABELS_ES[policy.line] : POLICY_LINE_LABELS[policy.line])}
              {policy.carrierName ? ` · ${policy.carrierName}` : ""}
            </p>
            {parseLimitsJson(policy.limits)
              .filter((limit) => limit.amount !== null)
              .map((limit) => (
                <p key={`${policy.id}-${limit.key}`} className="text-brand-slate">
                  {limit.label}: {formatCurrency(String(limit.amount))}
                </p>
              ))}
          </div>
        ))}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.figures}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label={copy.estimatedValue} value={formatCurrency(claim.estimatedValue?.toString())} />
          <Field label="RCV" value={formatCurrency(claim.rcvAmount?.toString())} />
          <Field label="ACV" value={formatCurrency(claim.acvAmount?.toString())} />
          <Field label={copy.demand} value={formatCurrency(claim.demandAmount?.toString())} />
          <Field label={copy.demandSent} value={day(claim.demandSentDate, lang)} />
          <Field label={copy.settlementAmount} value={formatCurrency(claim.settlementAmount?.toString())} />
          <Field label={copy.carrierPaid} value={formatCurrency(paid)} />
        </dl>
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.progress}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label={copy.initialContact} value={day(claim.initialContactDate, lang)} />
          <Field label={copy.appointment} value={day(claim.scheduledAppointmentDate, lang)} />
          <Field label={copy.inspectionDate} value={day(claim.lossInspectedDate, lang)} />
          <Field label={copy.estimateCreated} value={day(claim.estimateCreatedDate, lang)} />
          <Field label={copy.estimateSent} value={day(claim.estimateSentDate, lang)} />
          <Field label={copy.openTasks} value={String(claim.tasks.length)} />
        </dl>
        {claim.tasks.length ? (
          <ul className="mt-3 space-y-1 text-sm text-brand-white/90">
            {claim.tasks.map((task, index) => (
              <li key={task.id}>
                {translatedTasks[index] || task.title}
                {task.dueDate ? ` · ${copy.due} ${day(task.dueDate, lang)}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.contacts}</p>
        {claim.contacts.length === 0 ? (
          <p className="text-sm text-brand-slate">{copy.noContacts}</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.contacts.map((contact) => (
              <li key={contact.id}>
                {contact.name}
                {contact.company ? ` · ${contact.company}` : ""} ·{" "}
                {lang === "es" ? CONTACT_KIND_LABELS_ES[contact.kind] : CONTACT_KIND_LABELS[contact.kind]}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.contents}</p>
        {claim.contentsItems.length === 0 ? (
          <p className="text-sm text-brand-slate">{copy.noContents}</p>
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
        <p className="eyebrow mb-3">{copy.payments}</p>
        {claim.payments.length === 0 ? (
          <p className="text-sm text-brand-slate">{copy.noPayments}</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.payments.map((payment) => (
              <li key={payment.id}>
                {day(payment.date, lang)} ·{" "}
                {lang === "es" ? PAYMENT_TYPE_LABELS_ES[payment.type] : PAYMENT_TYPE_LABELS[payment.type]} ·{" "}
                {formatCurrency(payment.amount.toString())}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.notes}</p>
        {claim.notes.length === 0 ? (
          <p className="text-sm text-brand-slate">{copy.noNotes}</p>
        ) : (
          <p className="whitespace-pre-wrap text-sm text-brand-white/90">{notesText}</p>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">{copy.documents}</p>
        {claim.documents.length === 0 ? (
          <p className="text-sm text-brand-slate">{copy.noDocuments}</p>
        ) : (
          <ul className="space-y-1 text-sm text-brand-white/90">
            {claim.documents.map((doc) => (
              <li key={doc.id}>
                {doc.fileName} · {lang === "es" ? DOC_TYPE_LABELS_ES[doc.docType] : DOC_TYPE_LABELS[doc.docType]}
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
