"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ResumeProfile, ResumeExperienceItem } from "@/lib/db/schema";
import {
  formatYears,
  parseDateRange,
  relevantWorkMonths,
  totalWorkMonths,
} from "@/lib/parsing/experience-stats";

export type ResumeCardData = {
  id: string;
  originalFilename: string;
  mimeType: string;
  extractionStatus: "pending" | "ok" | "failed";
  extractionError: string | null;
  charCount: number | null;
  tokenEstimate: number | null;
  sourceKind: string;
  profile: ResumeProfile | null;
  rawText: string | null;
  extractedText: string | null;
  canRerun: boolean;
  documentType: "resume" | "linkedin_text" | "bio_text";
  isCurrent: boolean;
  archivedAt: string | null;
  receivedAt: string | null;
  topic: string | null;
  // Whether the file is downloadable (i.e. wasn't a local-only fallback).
  fileAvailable: boolean;
};

export function ResumeCards({
  resumes,
  relevantAnchor,
}: {
  resumes: ResumeCardData[];
  // Title used to filter "relevant experience" — usually the candidate's
  // current title or the role they're being assessed against. When omitted
  // we fall back to the parsed headline / most-recent role.
  relevantAnchor?: string | null;
}) {
  if (!resumes.length) {
    return <p className="text-sm text-slate-500">No documents uploaded yet.</p>;
  }

  const current = resumes.filter(
    (r) => r.documentType === "resume" && r.isCurrent,
  );
  const pastResumes = resumes.filter(
    (r) => r.documentType === "resume" && !r.isCurrent,
  );
  const profileDocs = resumes.filter(
    (r) => r.documentType === "linkedin_text" || r.documentType === "bio_text",
  );

  return (
    <div className="mt-3 space-y-6">
      <DocSection
        title="Current resume"
        empty="No current resume on file."
        items={current}
        relevantAnchor={relevantAnchor}
      />
      {pastResumes.length > 0 && (
        <DocSection
          title="Past resumes"
          items={pastResumes}
          relevantAnchor={relevantAnchor}
          collapsedByDefault
        />
      )}
      {profileDocs.length > 0 && (
        <DocSection
          title="LinkedIn / Bio profile documents"
          items={profileDocs}
          relevantAnchor={relevantAnchor}
        />
      )}
    </div>
  );
}

function DocSection({
  title,
  items,
  empty,
  relevantAnchor,
  collapsedByDefault,
}: {
  title: string;
  items: ResumeCardData[];
  empty?: string;
  relevantAnchor?: string | null;
  collapsedByDefault?: boolean;
}) {
  const [open, setOpen] = useState(!collapsedByDefault);
  return (
    <section>
      <header className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </h3>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-[11px] text-blue-700 hover:underline"
          >
            {open ? "Hide" : `Show ${items.length}`}
          </button>
        )}
      </header>
      {!items.length && empty && (
        <p className="text-sm text-slate-500">{empty}</p>
      )}
      {open && items.length > 0 && (
        <div className="space-y-4">
          {items.map((r) => (
            <ResumeCard key={r.id} resume={r} relevantAnchor={relevantAnchor} />
          ))}
        </div>
      )}
    </section>
  );
}

function ResumeCard({
  resume,
  relevantAnchor,
}: {
  resume: ResumeCardData;
  relevantAnchor?: string | null;
}) {
  const profile = resume.profile;
  const isLinkedIn = resume.sourceKind === "linkedin_text";
  const hasGeneratedResume = isLinkedIn && profile && hasAnyProfileContent(profile);
  const isPdf =
    resume.mimeType.toLowerCase().includes("pdf") ||
    resume.originalFilename.toLowerCase().endsWith(".pdf");

  const documentTypeLabel =
    resume.documentType === "resume"
      ? "Resume"
      : resume.documentType === "linkedin_text"
        ? "LinkedIn TXT"
        : "Bio TXT";

  return (
    <article className="overflow-hidden rounded-lg border bg-white text-sm shadow-sm">
      {/* ---- Header strip ---- */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {resume.fileAvailable ? (
            <a
              href={`/api/resume/${resume.id}/file`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-700 hover:underline"
              title="Open stored file"
            >
              {resume.originalFilename}
            </a>
          ) : (
            <span
              className="font-medium text-slate-900"
              title="File is not stored remotely. Re-upload to make it downloadable."
            >
              {resume.originalFilename}
            </span>
          )}
          <DocTypePill type={resume.documentType} label={documentTypeLabel} />
          {resume.documentType === "resume" && resume.isCurrent && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-800">
              Current
            </span>
          )}
          {resume.documentType === "resume" && !resume.isCurrent && (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600">
              Archived
            </span>
          )}
          <SourceBadge kind={resume.sourceKind} />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-slate-500">
          <span>
            {resume.charCount ?? 0} chars · ~{resume.tokenEstimate ?? 0} tokens
          </span>
          <StatusPill status={resume.extractionStatus} />
          <ResumeRerunButton resumeId={resume.id} canRerun={resume.canRerun} isPdf={isPdf} />
        </div>
      </header>

      {(resume.receivedAt || resume.topic) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b bg-white px-4 py-2 text-xs text-slate-600">
          {resume.receivedAt && (
            <span>
              <span className="font-medium text-slate-500">Received: </span>
              {formatDate(resume.receivedAt)}
            </span>
          )}
          {resume.topic && (
            <span>
              <span className="font-medium text-slate-500">Topic: </span>
              {resume.topic}
            </span>
          )}
        </div>
      )}

      {resume.extractionError && (
        <p className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {resume.extractionError}
        </p>
      )}

      <div className="space-y-6 p-4">
        {/* ---- Generated resume / normalized profile ---- */}
        {hasGeneratedResume && profile && (
          <GeneratedResume
            profile={profile}
            relevantAnchor={relevantAnchor ?? null}
          />
        )}

        {/* ---- Source-text tabs (Cleaned default, Raw secondary) ---- */}
        <SourceTextTabs cleaned={resume.extractedText} raw={resume.rawText} />

        {/* ---- Detailed structured grid ---- */}
        {isLinkedIn && profile && <ProfileDashboard profile={profile} />}
      </div>
    </article>
  );
}

function ResumeRerunButton({
  resumeId,
  canRerun,
  isPdf,
}: {
  resumeId: string;
  canRerun: boolean;
  isPdf: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rerun() {
    if (!canRerun || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/resume/${resumeId}/rerun`, {
        method: "POST",
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (data.error) {
        setError(data.error);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rerun extraction");
    } finally {
      setBusy(false);
    }
  }

  const label = busy
    ? "Re-running..."
    : isPdf
      ? "Re-run extraction / OCR"
      : "Re-run extraction";

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={rerun}
        disabled={!canRerun || busy}
        title={
          canRerun
            ? label
            : "Original file is not available in storage. Re-upload it to run extraction again."
        }
        className={
          "rounded border px-2.5 py-1 text-[11px] font-medium transition " +
          (!canRerun || busy
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100")
        }
      >
        {label}
      </button>
      {error && <p className="max-w-64 text-right text-[11px] text-red-600">{error}</p>}
      {!canRerun && !error && (
        <p className="max-w-64 text-right text-[11px] text-slate-400">
          Re-upload required to rerun extraction.
        </p>
      )}
    </div>
  );
}

// ---------- Generated Resume ----------

function GeneratedResume({
  profile,
  relevantAnchor,
}: {
  profile: ResumeProfile;
  relevantAnchor: string | null;
}) {
  // Anchor used for "relevant experience" — prefer an explicit caller-supplied
  // anchor (candidate's current title / target role), then the profile
  // headline, then the most-recent parsed role title.
  const anchor =
    relevantAnchor ||
    profile.headline ||
    profile.experienceItems?.[0]?.title ||
    null;

  const totalMonths = totalWorkMonths(profile.experienceItems);
  const relevantMonths = relevantWorkMonths(profile.experienceItems, anchor);
  const jobMini = getJobMini(profile.experienceItems);

  return (
    <section className="rounded-lg border border-slate-200 bg-gradient-to-b from-white to-slate-50/50 p-6 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Generated resume
        </h3>
        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-blue-800">
          From LinkedIn TXT
        </span>
      </div>

      {/* ---- Header: Name / Headline / Location ---- */}
      {profile.name && (
        <h2 className="text-3xl font-semibold tracking-tight text-slate-900">
          {profile.name}
        </h2>
      )}
      {(profile.headline || profile.location) && (
        <p className="mt-1 text-base text-slate-700">
          {profile.headline}
          {profile.headline && profile.location && (
            <span className="px-2 text-slate-400">·</span>
          )}
          {profile.location && (
            <span className="text-slate-600">{profile.location}</span>
          )}
        </p>
      )}

      {/* ---- Calculated metrics ---- */}
      {(totalMonths != null || relevantMonths != null) && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <MetricCard
            label="Years of work experience"
            value={formatYears(totalMonths)}
            caption="Inferred from parsed role dates (overlapping roles merged)."
          />
          <MetricCard
            label="Years of relevant experience"
            value={formatYears(relevantMonths)}
            caption={
              anchor
                ? `Roles whose title overlaps with “${anchor}”.`
                : "No anchor title available — relevant filter not applied."
            }
            muted={relevantMonths == null}
          />
        </div>
      )}

      {/* ---- About (now directly under header / metrics) ---- */}
      {profile.about && (
        <ResumeBlock label="About">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
            {profile.about}
          </p>
        </ResumeBlock>
      )}

      {/* ---- Summary boxes: always visible, even when parsing is thin ---- */}
      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <SummaryTextCard
          label="Education"
          body={profile.education}
          emptyLabel="No education found"
        />
        <SummaryTextCard
          label="Licenses & certifications"
          body={profile.certifications}
          emptyLabel="No certifications found"
        />
        <JobMiniCard item={jobMini} />
      </div>

      {/* ---- Experience ---- */}
      {(profile.experienceItems?.length ?? 0) > 0 && (
        <ResumeBlock label="Experience">
          <ol className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {profile.experienceItems!.map((it, i) => (
              <li key={i}>
                <ExperienceEntry item={it} />
              </li>
            ))}
          </ol>
        </ResumeBlock>
      )}
      {!profile.experienceItems?.length && profile.experience && (
        <ResumeBlock label="Experience">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
            {profile.experience}
          </p>
        </ResumeBlock>
      )}

      {/* ---- Remaining sections ---- */}
      <ResumeRowPair
        left={{ label: "Skills", body: profile.skills }}
        right={{ label: "Languages", body: profile.languages }}
      />
      <ResumeRowPair
        left={{ label: "Volunteering", body: profile.volunteering }}
        right={{ label: "Interests", body: profile.interests }}
      />
    </section>
  );
}

function MetricCard({
  label,
  value,
  caption,
  muted,
}: {
  label: string;
  value: string;
  caption?: string;
  muted?: boolean;
}) {
  return (
    <div
      className={
        "rounded-lg border bg-white px-4 py-3 " +
        (muted ? "border-slate-200" : "border-slate-200 shadow-sm")
      }
    >
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div
        className={
          "mt-1 text-2xl font-semibold tabular-nums " +
          (muted ? "text-slate-400" : "text-slate-900")
        }
      >
        {value}
      </div>
      {caption && <p className="mt-1 text-[11px] text-slate-500">{caption}</p>}
    </div>
  );
}

function SummaryTextCard({
  label,
  body,
  emptyLabel,
}: {
  label: string;
  body?: string;
  emptyLabel: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
      {body ? (
        <div className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
          {body}
        </div>
      ) : (
        <p className="mt-2 text-sm italic text-slate-400">{emptyLabel}</p>
      )}
    </div>
  );
}

function getJobMini(
  items: ResumeExperienceItem[] | undefined | null,
): ResumeExperienceItem | null {
  return items?.find((item) => item.title || item.company || item.dates) ?? null;
}

function monthsForExperienceItem(item: ResumeExperienceItem | null): number | null {
  if (!item?.dates) return null;
  const range = parseDateRange(item.dates);
  if (!range) return null;
  return (range.endY - range.startY) * 12 + (range.endM - range.startM) + 1;
}

function JobMiniCard({ item }: { item: ResumeExperienceItem | null }) {
  const years = formatYears(monthsForExperienceItem(item));
  const rows = [
    {
      label: "Job title",
      value: item?.title || "No job title found",
      empty: !item?.title,
    },
    {
      label: "Date range",
      value: item?.dates || "No date range found",
      empty: !item?.dates,
    },
    {
      label: "Years",
      value: years === "—" ? "No years found" : years,
      empty: years === "—",
    },
    {
      label: "Company",
      value: item?.company || "No company found",
      empty: !item?.company,
    },
  ];

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Job mini
      </div>
      <dl className="mt-2 space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[92px_1fr] gap-3 text-sm">
            <dt className="font-medium text-slate-500">{row.label}</dt>
            <dd className={row.empty ? "italic text-slate-400" : "text-slate-800"}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ExperienceEntry({ item }: { item: ResumeExperienceItem }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
      {item.dates && (
        <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
          {item.dates}
        </div>
      )}
      {item.title && (
        <div className="mt-0.5 text-base font-semibold text-slate-900">
          {item.title}
        </div>
      )}
      {item.company && (
        <div className="text-sm text-slate-700">{item.company}</div>
      )}
      {item.location && (
        <div className="text-xs text-slate-500">{item.location}</div>
      )}
      {item.description && (
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
          {item.description}
        </p>
      )}
    </div>
  );
}

function ResumeBlock({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5">
      <h4 className="mb-2 border-b border-slate-200 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </h4>
      {children}
    </div>
  );
}

function ResumeRowPair({
  left,
  right,
}: {
  left: { label: string; body?: string };
  right: { label: string; body?: string };
}) {
  if (!left.body && !right.body) return null;
  return (
    <div className="mt-5 grid grid-cols-2 gap-6">
      <div>
        {left.body && (
          <>
            <h4 className="mb-2 border-b border-slate-200 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {left.label}
            </h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {left.body}
            </p>
          </>
        )}
      </div>
      <div>
        {right.body && (
          <>
            <h4 className="mb-2 border-b border-slate-200 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {right.label}
            </h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {right.body}
            </p>
          </>
        )}
      </div>
    </div>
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

      <pre className="mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded border bg-slate-50 p-4 font-mono text-[12px] leading-relaxed text-slate-700">
        {current.body ?? "(no text available)"}
      </pre>
    </section>
  );
}

// ---------- structured profile dashboard ----------

function ProfileDashboard({ profile }: { profile: ResumeProfile }) {
  if (!hasAnyProfileContent(profile)) return null;

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          Parsed sections
        </h3>
        <span className="text-[11px] text-slate-500">
          Source-aligned view of each detected section
        </span>
      </div>

      <div className="space-y-3">
        {(profile.headline || profile.location) && (
          <div className="grid grid-cols-2 gap-3">
            <FactCard label="Headline" value={profile.headline} />
            <FactCard label="Location" value={profile.location} />
          </div>
        )}

        {(profile.about || profile.experience) && (
          <div className="grid grid-cols-12 gap-3">
            {profile.about && (
              <div className="col-span-5">
                <SectionCard
                  label="About"
                  body={profile.about}
                  accent="primary"
                />
              </div>
            )}
            {profile.experience && (
              <div className={profile.about ? "col-span-7" : "col-span-12"}>
                <SectionCard
                  label="Experience (raw)"
                  body={profile.experience}
                  accent="primary"
                />
              </div>
            )}
          </div>
        )}

        {(profile.education || profile.certifications) && (
          <div className="grid grid-cols-2 gap-3">
            <SectionCard label="Education" body={profile.education} />
            <SectionCard
              label="Licenses & certifications"
              body={profile.certifications}
            />
          </div>
        )}

        {(profile.skills || profile.languages) && (
          <div className="grid grid-cols-2 gap-3">
            <SectionCard label="Skills" body={profile.skills} />
            <SectionCard label="Languages" body={profile.languages} />
          </div>
        )}

        {(profile.volunteering || profile.interests) && (
          <div className="grid grid-cols-2 gap-3">
            <SectionCard label="Volunteering" body={profile.volunteering} />
            <SectionCard label="Interests" body={profile.interests} />
          </div>
        )}

        {(profile.honors ||
          profile.publications ||
          profile.projects ||
          profile.courses ||
          profile.recommendations ||
          profile.featured) && (
          <div className="grid grid-cols-3 gap-3">
            <SectionCard label="Honors & awards" body={profile.honors} />
            <SectionCard label="Publications" body={profile.publications} />
            <SectionCard label="Projects" body={profile.projects} />
            <SectionCard label="Courses" body={profile.courses} />
            <SectionCard label="Recommendations" body={profile.recommendations} />
            <SectionCard label="Featured" body={profile.featured} />
          </div>
        )}

        {(profile.posts || profile.comments) && (
          <div>
            <div className="mb-1.5 mt-1 flex items-center gap-2">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Social context · lower confidence
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <div className="grid grid-cols-2 gap-3">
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

function hasAnyProfileContent(p: ResumeProfile): boolean {
  return Boolean(
    p.headline ||
      p.location ||
      p.about ||
      p.experience ||
      p.experienceItems?.length ||
      p.education ||
      p.certifications ||
      p.skills ||
      p.languages ||
      p.volunteering ||
      p.interests ||
      p.honors ||
      p.publications ||
      p.projects ||
      p.recommendations ||
      p.courses ||
      p.featured ||
      p.posts ||
      p.comments,
  );
}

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

function DocTypePill({
  type,
  label,
}: {
  type: ResumeCardData["documentType"];
  label: string;
}) {
  const cls =
    type === "resume"
      ? "border-blue-200 bg-blue-50 text-blue-800"
      : type === "linkedin_text"
        ? "border-violet-200 bg-violet-50 text-violet-800"
        : "border-amber-200 bg-amber-50 text-amber-800";
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${cls}`}
    >
      {label}
    </span>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 10);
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
