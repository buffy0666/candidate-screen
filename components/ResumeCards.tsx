"use client";

import { useState } from "react";
import type { ResumeProfile } from "@/lib/db/schema";

export type ResumeCardData = {
  id: string;
  originalFilename: string;
  extractionStatus: "pending" | "ok" | "failed";
  extractionError: string | null;
  charCount: number | null;
  tokenEstimate: number | null;
  sourceKind: string;
  profile: ResumeProfile | null;
  rawText: string | null;
  extractedText: string | null;
};

export function ResumeCards({ resumes }: { resumes: ResumeCardData[] }) {
  if (!resumes.length) {
    return <p className="text-sm text-slate-500">No resume uploaded yet.</p>;
  }
  return (
    <div className="mt-3 space-y-4">
      {resumes.map((r) => (
        <ResumeCard key={r.id} resume={r} />
      ))}
    </div>
  );
}

function ResumeCard({ resume }: { resume: ResumeCardData }) {
  const profile = resume.profile;
  const isLinkedIn = resume.sourceKind === "linkedin_text";

  return (
    <article className="overflow-hidden rounded-lg border bg-white text-sm shadow-sm">
      {/* ---- Header strip ---- */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-900">
            {resume.originalFilename}
          </span>
          <SourceBadge kind={resume.sourceKind} />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>
            {resume.charCount ?? 0} chars · ~{resume.tokenEstimate ?? 0} tokens
          </span>
          <StatusPill status={resume.extractionStatus} />
        </div>
      </header>

      {resume.extractionError && (
        <p className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {resume.extractionError}
        </p>
      )}

      <div className="space-y-5 p-4">
        {/* ---- Source-text tabs (Cleaned default, Raw secondary) ---- */}
        <SourceTextTabs
          cleaned={resume.extractedText}
          raw={resume.rawText}
        />

        {/* ---- Structured profile dashboard ---- */}
        {isLinkedIn && profile && <ProfileDashboard profile={profile} />}
      </div>
    </article>
  );
}

// ---------- source-text tabs ----------

function SourceTextTabs({
  cleaned,
  raw,
}: {
  cleaned: string | null;
  raw: string | null;
}) {
  const tabs: Array<{ key: "cleaned" | "raw"; label: string; body: string | null }> = [
    { key: "cleaned", label: "Cleaned text", body: cleaned },
    { key: "raw", label: "Raw text", body: raw },
  ];
  // Cleaned is the primary/default tab — most useful artifact for recruiters.
  const [active, setActive] = useState<"cleaned" | "raw">("cleaned");
  const current = tabs.find((t) => t.key === active) ?? tabs[0];

  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Source text"
          className="inline-flex rounded-md border bg-slate-50 p-0.5 text-xs"
        >
          {tabs.map((t) => {
            const isActive = active === t.key;
            const disabled = !t.body;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={isActive}
                type="button"
                disabled={disabled}
                onClick={() => setActive(t.key)}
                className={
                  "rounded-[5px] px-2.5 py-1 transition " +
                  (isActive
                    ? "bg-white font-medium text-slate-900 shadow-sm"
                    : disabled
                      ? "cursor-not-allowed text-slate-300"
                      : "text-slate-600 hover:text-slate-900")
                }
              >
                {t.label}
                {t.key === "cleaned" && !cleaned && " (none)"}
                {t.key === "raw" && !raw && " (none)"}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          {active === "cleaned"
            ? "AI-friendly view used for scoring"
            : "Original upload — kept verbatim for audit"}
        </p>
      </div>

      <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded border bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
        {current.body ?? "(no text available)"}
      </pre>
    </section>
  );
}

// ---------- structured profile dashboard ----------

function ProfileDashboard({ profile }: { profile: ResumeProfile }) {
  const hasAny =
    profile.headline ||
    profile.location ||
    profile.about ||
    profile.experience ||
    profile.education ||
    profile.certifications ||
    profile.skills ||
    profile.languages ||
    profile.volunteering ||
    profile.interests ||
    profile.honors ||
    profile.publications ||
    profile.projects ||
    profile.recommendations ||
    profile.courses ||
    profile.featured ||
    profile.posts ||
    profile.comments;

  if (!hasAny) return null;

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          Structured profile
        </h3>
        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-blue-800">
          LinkedIn
        </span>
      </div>

      <div className="space-y-3">
        {/* Row 1 — Headline | Location */}
        {(profile.headline || profile.location) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <FactCard label="Headline" value={profile.headline} />
            <FactCard label="Location" value={profile.location} />
          </div>
        )}

        {/* Row 2 — About (full width) */}
        {profile.about && (
          <SectionCard label="About" body={profile.about} accent="primary" />
        )}

        {/* Row 3 — Experience (full width) */}
        {profile.experience && (
          <SectionCard
            label="Experience"
            body={profile.experience}
            accent="primary"
          />
        )}

        {/* Row 4 — Education | Certifications */}
        {(profile.education || profile.certifications) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SectionCard label="Education" body={profile.education} />
            <SectionCard
              label="Licenses & certifications"
              body={profile.certifications}
            />
          </div>
        )}

        {/* Row 5 — Skills | Languages */}
        {(profile.skills || profile.languages) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SectionCard label="Skills" body={profile.skills} />
            <SectionCard label="Languages" body={profile.languages} />
          </div>
        )}

        {/* Row 6 — Volunteering | Interests */}
        {(profile.volunteering || profile.interests) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SectionCard label="Volunteering" body={profile.volunteering} />
            <SectionCard label="Interests" body={profile.interests} />
          </div>
        )}

        {/* Extras (only render if present) — kept compact below the core grid */}
        {(profile.honors ||
          profile.publications ||
          profile.projects ||
          profile.courses ||
          profile.recommendations ||
          profile.featured) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SectionCard label="Honors & awards" body={profile.honors} />
            <SectionCard label="Publications" body={profile.publications} />
            <SectionCard label="Projects" body={profile.projects} />
            <SectionCard label="Courses" body={profile.courses} />
            <SectionCard
              label="Recommendations"
              body={profile.recommendations}
            />
            <SectionCard label="Featured" body={profile.featured} />
          </div>
        )}

        {/* Row 7 — Posts | Comments (lower-confidence social context) */}
        {(profile.posts || profile.comments) && (
          <div>
            <div className="mb-1.5 mt-1 flex items-center gap-2">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Social context · lower confidence
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SectionCard label="Posts" body={profile.posts} muted />
              <SectionCard label="Comments" body={profile.comments} muted />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ---------- shared bits ----------

function FactCard({ label, value }: { label: string; value?: string }) {
  if (!value) return <div className="hidden md:block" aria-hidden="true" />;
  return (
    <div className="rounded-md border bg-white px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className="mt-0.5 text-sm text-slate-900">{value}</div>
    </div>
  );
}

function SectionCard({
  label,
  body,
  accent,
  muted,
}: {
  label: string;
  body?: string;
  accent?: "primary";
  muted?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!body) return null;
  const COLLAPSED = accent === "primary" ? 900 : 500;
  const tooLong = body.length > COLLAPSED;
  const shown = expanded || !tooLong ? body : body.slice(0, COLLAPSED) + "…";

  return (
    <div
      className={
        "rounded-md border px-3 py-2.5 " +
        (muted
          ? "border-slate-200 bg-slate-50/60"
          : accent === "primary"
            ? "border-slate-200 bg-white"
            : "border-slate-200 bg-white")
      }
    >
      <div className="flex items-center justify-between">
        <h4
          className={
            "text-[10px] font-semibold uppercase tracking-wide " +
            (muted ? "text-slate-500" : "text-slate-700")
          }
        >
          {label}
        </h4>
        {tooLong && (
          <button
            type="button"
            className="text-[10px] text-blue-700 hover:underline"
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
      <p
        className={
          "mt-1 whitespace-pre-wrap text-xs leading-relaxed " +
          (muted ? "text-slate-600" : "text-slate-800")
        }
      >
        {shown}
      </p>
    </div>
  );
}

function StatusPill({ status }: { status: "pending" | "ok" | "failed" }) {
  const map = {
    ok: "border-green-200 bg-green-50 text-green-800",
    failed: "border-red-200 bg-red-50 text-red-800",
    pending: "border-amber-200 bg-amber-50 text-amber-800",
  } as const;
  return (
    <span
      className={
        "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
        map[status]
      }
    >
      {status}
    </span>
  );
}

function SourceBadge({ kind }: { kind: string }) {
  const label =
    kind === "linkedin_text"
      ? "LinkedIn TXT"
      : kind === "txt"
        ? "TXT"
        : kind === "pdf"
          ? "PDF"
          : kind === "html"
            ? "HTML"
            : kind;
  return (
    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-700">
      {label}
    </span>
  );
}
