"use client";

import Link from "next/link";
import { useState } from "react";
import { formatYears } from "@/lib/parsing/experience-stats";

export type AssessmentCardData = {
  id: string;
  candidateId: string;
  candidateName: string | null;
  candidateTitle: string | null;
  candidateLocation: string | null;
  acId: string | null;
  accountId: string;
  isStale: boolean;

  score: number | null;
  label: "great" | "good" | "fair" | "poor" | null;
  recommendation:
    | "advance"
    | "review_manually"
    | "hold"
    | "reject"
    | null;
  confidence: "high" | "medium" | "low" | null;
  gateStatus: "meets" | "borderline" | "misses" | null;
  totalYears: number | null;
  relevantYears: number | null;
  strengths: string[];
  gaps: string[];
  redFlags: string[];
  missingInfo: string[];
  reasoningSummary: string | null;
  clientSubmitText: string | null;
  clientRejectText: string | null;
};

const LABEL_CLASS: Record<string, string> = {
  great: "bg-emerald-100 text-emerald-800 border-emerald-200",
  good: "bg-green-100 text-green-800 border-green-200",
  fair: "bg-amber-100 text-amber-800 border-amber-200",
  poor: "bg-red-100 text-red-800 border-red-200",
};

const REC_CLASS: Record<string, string> = {
  advance: "bg-emerald-600 text-white border-emerald-700",
  review_manually: "bg-amber-500 text-white border-amber-600",
  hold: "bg-slate-500 text-white border-slate-600",
  reject: "bg-red-600 text-white border-red-700",
};

const REC_LABEL: Record<string, string> = {
  advance: "Advance",
  review_manually: "Review manually",
  hold: "Hold",
  reject: "Reject for this role",
};

const CONF_CLASS: Record<string, string> = {
  high: "bg-blue-50 text-blue-800 border-blue-200",
  medium: "bg-slate-50 text-slate-700 border-slate-200",
  low: "bg-slate-50 text-slate-500 border-slate-200",
};

const GATE_CLASS: Record<string, string> = {
  meets: "bg-emerald-50 text-emerald-800 border-emerald-200",
  borderline: "bg-amber-50 text-amber-800 border-amber-200",
  misses: "bg-red-50 text-red-800 border-red-200",
};

export function AssessmentCard({ data }: { data: AssessmentCardData }) {
  return (
    <article className="overflow-hidden rounded-lg border bg-white shadow-sm">
      {/* ---- Header ---- */}
      <header className="border-b bg-slate-50 px-5 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {data.acId ? (
              <Link
                href={`/accounts/${data.accountId}/candidates/${data.acId}`}
                className="text-lg font-semibold text-blue-700 hover:underline"
              >
                {data.candidateName ?? "(no name)"}
              </Link>
            ) : (
              <span className="text-lg font-semibold text-slate-900">
                {data.candidateName ?? "(no name)"}
              </span>
            )}
            <div className="text-sm text-slate-600">
              {data.candidateTitle ?? "—"}
              <span className="px-2 text-slate-400">·</span>
              {data.candidateLocation ?? "—"}
            </div>
            {data.isStale && (
              <div className="mt-2 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                New candidate data available
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.recommendation && (
              <span
                className={
                  "rounded-md border px-3 py-1.5 text-xs font-semibold uppercase tracking-wide " +
                  REC_CLASS[data.recommendation]
                }
              >
                {REC_LABEL[data.recommendation]}
              </span>
            )}
            {data.confidence && (
              <span
                className={
                  "rounded-md border px-2 py-1 text-[10px] font-medium uppercase tracking-wide " +
                  CONF_CLASS[data.confidence]
                }
                title="Confidence in this assessment based on evidence quality"
              >
                {data.confidence} confidence
              </span>
            )}
            {data.gateStatus && (
              <span
                className={
                  "rounded-md border px-2 py-1 text-[10px] font-medium uppercase tracking-wide " +
                  GATE_CLASS[data.gateStatus]
                }
                title="Whether the candidate clears the JD's hard requirements"
              >
                gate: {data.gateStatus}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ---- Body: 2-col layout. Left = assessment. Right = client text. ---- */}
      <div className="grid grid-cols-12 gap-5 p-5">
        {/* ---------- Left column ---------- */}
        <div className="col-span-12 space-y-4 lg:col-span-7">
          {/* Stat strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label="Score"
              value={
                data.score != null ? (
                  <span className="flex items-baseline gap-2">
                    <span>{data.score.toFixed(0)}</span>
                    {data.label && (
                      <span
                        className={
                          "rounded border px-1.5 py-0.5 text-[10px] uppercase " +
                          LABEL_CLASS[data.label]
                        }
                      >
                        {data.label}
                      </span>
                    )}
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <Stat label="Work experience" value={formatYears(toMonths(data.totalYears))} />
            <Stat
              label="Relevant experience"
              value={formatYears(toMonths(data.relevantYears))}
              caption="Anchored on JD"
            />
            <Stat
              label="Recommendation"
              value={data.recommendation ? REC_LABEL[data.recommendation] : "—"}
            />
          </div>

          {data.reasoningSummary && (
            <Block label="Reasoning">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {data.reasoningSummary}
              </p>
            </Block>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <BulletBlock
              label="Strengths"
              items={data.strengths}
              tone="positive"
              empty="No notable strengths surfaced."
            />
            <BulletBlock
              label="Gaps"
              items={data.gaps}
              tone="neutral"
              empty="No notable gaps surfaced."
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <BulletBlock
              label="Red flags"
              items={data.redFlags}
              tone="warning"
              empty="No red flags identified."
              caption="Reasons to slow down — distinct from gaps."
            />
            <BulletBlock
              label="Missing / uncertain"
              items={data.missingInfo}
              tone="muted"
              empty="No material gaps in the input data."
              caption="Things the model could not determine from available evidence."
            />
          </div>
        </div>

        {/* ---------- Right column: Client text ---------- */}
        <div className="col-span-12 lg:col-span-5">
          <ClientTextPanel
            submit={data.clientSubmitText}
            reject={data.clientRejectText}
            recommendation={data.recommendation}
          />
        </div>
      </div>
    </article>
  );
}

// ---------- Client text panel ----------

function ClientTextPanel({
  submit,
  reject,
  recommendation,
}: {
  submit: string | null;
  reject: string | null;
  recommendation: AssessmentCardData["recommendation"];
}) {
  // Default tab leans on the recommendation: lean-positive recs default to
  // Submit, lean-negative recs default to Reject. Recruiters can flip.
  const defaultTab: "submit" | "reject" =
    recommendation === "reject" || recommendation === "hold"
      ? "reject"
      : "submit";
  const [tab, setTab] = useState<"submit" | "reject">(defaultTab);
  const [copied, setCopied] = useState<"submit" | "reject" | null>(null);
  const body = tab === "submit" ? submit : reject;
  const heading =
    tab === "submit"
      ? "Client submission summary"
      : "Client rejection summary";
  const subheading =
    tab === "submit"
      ? "Positive but honest. Reference strengths first; acknowledge weaker areas professionally."
      : "Evidence-based reasons not to submit. Concise and professional.";

  async function copy() {
    if (!body) return;
    try {
      await navigator.clipboard.writeText(body);
      setCopied(tab);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // ignore — user can select text manually
    }
  }

  return (
    <div className="rounded-lg border bg-slate-50/40 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b bg-white px-3 py-2">
        <div
          role="tablist"
          aria-label="Client-facing text"
          className="inline-flex rounded-md border bg-slate-100 p-0.5 text-xs"
        >
          <TabButton
            label="Submit"
            active={tab === "submit"}
            onClick={() => setTab("submit")}
          />
          <TabButton
            label="Reject"
            active={tab === "reject"}
            onClick={() => setTab("reject")}
          />
        </div>
        <button
          type="button"
          onClick={copy}
          disabled={!body}
          className="rounded border px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {copied === tab ? "Copied" : "Copy"}
        </button>
      </div>

      <div className="p-4">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {heading}
        </h4>
        <p className="mt-0.5 text-[11px] text-slate-500">{subheading}</p>
        <div className="mt-3 whitespace-pre-wrap rounded border bg-white px-3 py-3 text-sm leading-relaxed text-slate-800 min-h-[180px]">
          {body ?? "(not generated yet)"}
        </div>
      </div>
    </div>
  );
}

function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      type="button"
      onClick={onClick}
      className={
        "rounded-[5px] px-3 py-1 transition " +
        (active
          ? "bg-white font-medium text-slate-900 shadow-sm"
          : "text-slate-600 hover:text-slate-900")
      }
    >
      {label}
    </button>
  );
}

// ---------- small primitives ----------

function Stat({
  label,
  value,
  caption,
}: {
  label: string;
  value: React.ReactNode;
  caption?: string;
}) {
  return (
    <div className="rounded-md border bg-white px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div className="mt-0.5 text-base font-semibold text-slate-900">
        {value}
      </div>
      {caption && (
        <div className="text-[10px] text-slate-500">{caption}</div>
      )}
    </div>
  );
}

function Block({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </h4>
      {children}
    </div>
  );
}

function BulletBlock({
  label,
  items,
  tone,
  empty,
  caption,
}: {
  label: string;
  items: string[];
  tone: "positive" | "neutral" | "warning" | "muted";
  empty: string;
  caption?: string;
}) {
  const toneCls =
    tone === "positive"
      ? "border-emerald-100 bg-emerald-50/40"
      : tone === "warning"
        ? "border-red-100 bg-red-50/40"
        : tone === "muted"
          ? "border-slate-200 bg-slate-50/60"
          : "border-slate-200 bg-white";
  const labelCls =
    tone === "positive"
      ? "text-emerald-800"
      : tone === "warning"
        ? "text-red-800"
        : tone === "muted"
          ? "text-slate-500"
          : "text-slate-700";

  return (
    <div className={"rounded-md border px-3 py-2.5 " + toneCls}>
      <h4
        className={
          "text-[10px] font-semibold uppercase tracking-wider " + labelCls
        }
      >
        {label}
      </h4>
      {caption && (
        <p className="mt-0.5 text-[10px] text-slate-500">{caption}</p>
      )}
      {items.length ? (
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-800">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-xs italic text-slate-500">{empty}</p>
      )}
    </div>
  );
}

function toMonths(years: number | null): number | null {
  if (years == null) return null;
  return Math.round(years * 12);
}
