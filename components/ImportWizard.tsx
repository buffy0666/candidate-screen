"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CANONICAL_FIELDS, type CanonicalField } from "@/lib/import/columnMap";
import { ImportStatusPill } from "@/components/ImportStatusPill";

type ImportMode = "file" | "manual" | "batch";

type ImportStatus = "complete" | "needs_qc" | "needs_update";

type BatchPreviewItem = {
  filename: string;
  fields: Partial<Record<CanonicalField, string>>;
  sourceKind: string;
  charCount: number;
  warning?: string;
  error?: string;
};

type BatchPreviewSkipped = {
  filename: string;
  reason: string;
};

type BatchPreviewResponse = {
  items: BatchPreviewItem[];
  skipped: BatchPreviewSkipped[];
};
type ManualField =
  | "full_name"
  | "email"
  | "phone"
  | "location"
  | "linkedin_url"
  | "current_title"
  | "years_experience"
  | "resume_url"
  | "notes";

type ManualFieldConfig = {
  key: ManualField;
  label: string;
  multiline?: boolean;
  fullWidth?: boolean;
  requiredHint?: boolean;
};

const MANUAL_FIELDS: readonly ManualFieldConfig[] = [
  { key: "full_name", label: "Full name", requiredHint: true },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "location", label: "Location" },
  { key: "linkedin_url", label: "LinkedIn URL" },
  { key: "current_title", label: "Current title" },
  { key: "years_experience", label: "Years of experience" },
  { key: "resume_url", label: "Resume URL" },
  { key: "notes", label: "Notes", multiline: true, fullWidth: true },
] as const;

const EMPTY_MANUAL: Record<ManualField, string> = {
  full_name: "",
  email: "",
  phone: "",
  location: "",
  linkedin_url: "",
  current_title: "",
  years_experience: "",
  resume_url: "",
  notes: "",
};

type PreviewResponse = {
  headers: string[];
  rows: Record<string, string>[];
  suggestedMap: Record<string, CanonicalField>;
};

type CommitResponse = {
  importBatchId: string;
  insertedCandidateIds: string[];
  insertedAccountCandidateIds: string[];
  weakMatchCount: number;
  errors: Array<unknown>;
  insertedCandidates: Array<{
    id: string;
    accountCandidateId: string;
    fullName: string;
    currentTitle: string | null;
    email: string | null;
    location: string | null;
    matchStrength: "strong" | "created" | "weak_review";
    importStatus: ImportStatus;
  }>;
};

type JobOption = {
  id: string;
  title: string;
  company: string | null;
};

type ScoreResponse = {
  scored: number;
  errors: number;
};

export function ImportWizard({
  accountId,
  jobs,
}: {
  accountId: string;
  jobs: JobOption[];
}) {
  const [mode, setMode] = useState<ImportMode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [manual, setManual] = useState<Record<ManualField, string>>(EMPTY_MANUAL);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, CanonicalField | "">>({});
  const [committing, setCommitting] = useState(false);
  const [result, setResult] = useState<CommitResponse | null>(null);
  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id ?? "");
  const [scoring, setScoring] = useState(false);
  const [scoreResult, setScoreResult] = useState<ScoreResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batchScanning, setBatchScanning] = useState(false);
  const [batchPreview, setBatchPreview] = useState<BatchPreviewResponse | null>(null);
  const batchInputRef = useRef<HTMLInputElement | null>(null);

  function resetFlow() {
    setPreview(null);
    setMapping({});
    setResult(null);
    setScoreResult(null);
    setError(null);
    setBatchPreview(null);
  }

  function switchMode(nextMode: ImportMode) {
    setMode(nextMode);
    resetFlow();
  }

  function buildManualCommitPayload() {
    const row = Object.fromEntries(
      Object.entries(manual)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => value.length > 0),
    ) as Record<string, string>;

    if (!row.full_name && !row.email) {
      return null;
    }

    const columnMap = Object.fromEntries(
      Object.keys(row).map((key) => [key, key as CanonicalField]),
    ) as Record<string, CanonicalField>;

    const baseName = row.full_name ?? row.email ?? "candidate";
    const safeName = baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "candidate";

    return {
      filename: `manual-${safeName}`,
      columnMap,
      rows: [row],
      importStatus: "complete" as const,
    };
  }

  async function onPreview() {
    if (!file) return;
    setError(null);
    setResult(null);
    setScoreResult(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/accounts/${accountId}/import/preview`, {
      method: "POST",
      body: fd,
    });
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = (await res.json()) as PreviewResponse;
    setPreview(data);
    setMapping(data.suggestedMap);
  }

  async function onCommit() {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    setScoreResult(null);
    const cleaned: Record<string, CanonicalField> = {};
    for (const [k, v] of Object.entries(mapping)) {
      if (v) cleaned[k] = v as CanonicalField;
    }
    const res = await fetch(`/api/accounts/${accountId}/import/commit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        filename: file?.name ?? "import",
        columnMap: cleaned,
        rows: preview.rows,
      }),
    });
    setCommitting(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = (await res.json()) as CommitResponse;
    setResult(data);
  }

  async function onBatchPick(files: FileList | null) {
    if (!files || !files.length) return;
    setError(null);
    setResult(null);
    setScoreResult(null);
    setBatchPreview(null);
    setBatchScanning(true);
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("files", f, f.name);
    try {
      const res = await fetch(`/api/accounts/${accountId}/import/batch`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      const data = (await res.json()) as BatchPreviewResponse;
      setBatchPreview(data);
    } finally {
      setBatchScanning(false);
    }
  }

  async function onBatchCommit() {
    if (!batchPreview) return;
    const files = batchInputRef.current?.files;
    if (!files?.length) {
      setError("Please pick the batch-import folder again.");
      return;
    }

    setCommitting(true);
    setError(null);
    setResult(null);
    setScoreResult(null);

    const fd = new FormData();
    for (const file of Array.from(files)) fd.append("files", file, file.name);

    const res = await fetch(`/api/accounts/${accountId}/import/batch/commit`, {
      method: "POST",
      body: fd,
    });

    setCommitting(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = (await res.json()) as CommitResponse;
    setResult(data);
  }

  async function onManualCommit() {
    const payload = buildManualCommitPayload();
    if (!payload) {
      setError("Enter at least a full name or an email for the candidate.");
      return;
    }

    setCommitting(true);
    setError(null);
    setResult(null);
    setScoreResult(null);

    const res = await fetch(`/api/accounts/${accountId}/import/commit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });

    setCommitting(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }

    const data = (await res.json()) as CommitResponse;
    setResult(data);
  }

  async function onRunAssessment() {
    if (!result || !selectedJobId) return;
    setScoring(true);
    setError(null);
    const res = await fetch(`/api/accounts/${accountId}/score/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobDescriptionId: selectedJobId,
        scope: "selected",
        candidateIds: result.insertedCandidateIds,
        importBatchId: result.importBatchId,
      }),
    });
    setScoring(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = (await res.json()) as ScoreResponse;
    setScoreResult(data);
  }

  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? null;

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-lg border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-slate-900">Import source</h2>
            <p className="mt-1 text-sm text-slate-600">
              Upload a spreadsheet or enter one candidate by hand. Manual entry uses the same normalize and merge flow as CSV imports.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Import mode"
            className="inline-flex rounded-md border bg-slate-50 p-0.5 text-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "file"}
              onClick={() => switchMode("file")}
              className={
                "rounded-[5px] px-3 py-1.5 transition " +
                (mode === "file"
                  ? "bg-white font-medium text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900")
              }
            >
              File import
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              onClick={() => switchMode("manual")}
              className={
                "rounded-[5px] px-3 py-1.5 transition " +
                (mode === "manual"
                  ? "bg-white font-medium text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900")
              }
            >
              Manual candidate
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "batch"}
              onClick={() => switchMode("batch")}
              className={
                "rounded-[5px] px-3 py-1.5 transition " +
                (mode === "batch"
                  ? "bg-white font-medium text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900")
              }
            >
              Batch import
            </button>
          </div>
        </div>

        {mode === "file" && (
          <>
            <label className="mt-4 block text-sm font-medium">Upload file</label>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                resetFlow();
              }}
              className="mt-2 block"
            />
            <button
              type="button"
              disabled={!file}
              onClick={onPreview}
              className="mt-3 rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              Preview
            </button>
          </>
        )}

        {mode === "batch" && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-slate-600">
              Pick a folder of resumes (PDF, HTML, or TXT). Each file is run
              through the same OCR/parsing pipeline used for single uploads.
              Extracted candidates default to{" "}
              <span className="font-medium text-slate-700">Needs Update</span>
              {" "}so a recruiter can review them before they&apos;re marked Complete.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={batchInputRef}
                type="file"
                multiple
                // webkitdirectory is the cross-browser way to surface a folder
                // picker without leaking absolute filesystem paths.
                // @ts-expect-error - non-standard but widely supported
                webkitdirectory=""
                directory=""
                onChange={(e) => onBatchPick(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => batchInputRef.current?.click()}
                disabled={batchScanning}
                className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                {batchScanning ? "Scanning folder…" : "Batch Import"}
              </button>
              {batchPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setBatchPreview(null);
                    if (batchInputRef.current) batchInputRef.current.value = "";
                  }}
                  className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  Pick a different folder
                </button>
              )}
            </div>

            {batchPreview && (
              <div className="space-y-3 rounded border bg-slate-50 p-3">
                <div className="text-sm text-slate-700">
                  <span className="font-medium">{batchPreview.items.length}</span>
                  {" "}supported file{batchPreview.items.length === 1 ? "" : "s"} ready.
                  {batchPreview.skipped.length > 0 && (
                    <>
                      {" "}{batchPreview.skipped.length} skipped.
                    </>
                  )}
                </div>

                {batchPreview.items.length > 0 && (
                  <div className="overflow-hidden rounded border bg-white">
                    <table className="min-w-full divide-y divide-slate-100 text-sm">
                      <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                        <tr>
                          <th className="px-3 py-2">File</th>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Location</th>
                          <th className="px-3 py-2">Current title</th>
                          <th className="px-3 py-2">Import status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {batchPreview.items.map((it) => (
                          <tr key={it.filename} className="align-top">
                            <td className="px-3 py-2 text-slate-700">
                              <div className="font-mono text-[11px] text-slate-600">
                                {it.filename}
                              </div>
                              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                                {it.sourceKind}
                                {it.error ? ` · ${it.error}` : ""}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              {it.fields.full_name ?? <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              {it.fields.location ?? <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              {it.fields.current_title ?? <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              <ImportStatusPill value="needs_update" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {batchPreview.skipped.length > 0 && (
                  <details className="rounded border bg-white p-3 text-sm text-slate-700">
                    <summary className="cursor-pointer font-medium">
                      Skipped files ({batchPreview.skipped.length})
                    </summary>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {batchPreview.skipped.map((s) => (
                        <li key={s.filename}>
                          <span className="font-mono">{s.filename}</span>
                          {" "}— {s.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <button
                  type="button"
                  disabled={committing || !batchPreview.items.length}
                  onClick={onBatchCommit}
                  className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
                >
                  {committing ? "Importing…" : `Import ${batchPreview.items.length} candidate${batchPreview.items.length === 1 ? "" : "s"}`}
                </button>
              </div>
            )}
          </div>
        )}

        {mode === "manual" && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {MANUAL_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className={field.fullWidth ? "sm:col-span-2" : undefined}
                >
                  <span className="block text-sm font-medium text-slate-700">
                    {field.label}
                    {field.requiredHint && (
                      <span className="ml-1 text-xs font-normal text-slate-500">
                        (or enter email instead)
                      </span>
                    )}
                  </span>
                  {field.multiline ? (
                    <textarea
                      value={manual[field.key]}
                      onChange={(e) => {
                        setManual((current) => ({
                          ...current,
                          [field.key]: e.target.value,
                        }));
                        setError(null);
                      }}
                      rows={4}
                      className="mt-1 w-full rounded border px-3 py-2 text-sm"
                      placeholder={field.label}
                    />
                  ) : (
                    <input
                      value={manual[field.key]}
                      onChange={(e) => {
                        setManual((current) => ({
                          ...current,
                          [field.key]: e.target.value,
                        }));
                        setError(null);
                      }}
                      className="mt-1 w-full rounded border px-3 py-2 text-sm"
                      placeholder={field.label}
                    />
                  )}
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={committing}
              onClick={onManualCommit}
              className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              {committing ? "Importing…" : "Import this candidate"}
            </button>
          </>
        )}
      </div>

      {preview && mode === "file" && (
        <div className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Map columns</h2>
          <p className="text-sm text-slate-600">
            {preview.rows.length} rows detected. Map each source column to a
            canonical field (or leave blank to skip).
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {preview.headers.map((h) => (
              <div key={h} className="flex items-center gap-2">
                <code className="flex-1 text-sm text-slate-700">{h}</code>
                <select
                  value={mapping[h] ?? ""}
                  onChange={(e) =>
                    setMapping((m) => ({ ...m, [h]: e.target.value as CanonicalField | "" }))
                  }
                  className="rounded border px-2 py-1 text-sm"
                >
                  <option value="">(skip)</option>
                  {CANONICAL_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={committing}
            onClick={onCommit}
            className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            {committing ? "Importing…" : "Import into this account"}
          </button>
        </div>
      )}

      {result && (
        <div className="space-y-4 rounded-lg border border-green-200 bg-green-50 p-4">
          <div>
            <p className="text-sm font-medium text-green-900">
              Step 1 complete. Imported {result.insertedCandidateIds.length} candidates into this account.
            </p>
            <p className="mt-1 text-sm text-green-800">
              {result.errors.length} row issues were logged.
              {result.weakMatchCount > 0 && (
                <>
                  {" "}
                  {result.weakMatchCount} possible duplicate{result.weakMatchCount === 1 ? "" : "s"} were flagged for admin review.
                </>
              )}{" "}
              Next, pick the JD you want this batch assessed against.
            </p>
          </div>

          <div className="rounded-lg border bg-white p-4">
            <h3 className="font-medium">Step 2 — select the job description</h3>
            {!jobs.length ? (
              <div className="mt-3 space-y-3 text-sm text-slate-700">
                <p>
                  This account has no job descriptions yet, so this workflow can&apos;t continue until you add one.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Link
                    href={`/accounts/${accountId}/jds/new`}
                    className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
                  >
                    Create job description
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <select
                  value={selectedJobId}
                  onChange={(e) => setSelectedJobId(e.target.value)}
                  className="w-full rounded border px-3 py-2 text-sm"
                >
                  {jobs.map((job) => (
                    <option key={job.id} value={job.id}>
                      {job.title}
                      {job.company ? ` · ${job.company}` : ""}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={onRunAssessment}
                    disabled={!selectedJobId || scoring}
                    className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
                  >
                    {scoring ? "Scoring this import…" : "Run assessment for this import"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {scoreResult && selectedJob && (
            <div className="rounded-lg border bg-white p-4">
              <h3 className="font-medium">Step 3 — assessment ready</h3>
              <p className="mt-1 text-sm text-slate-700">
                Scored {scoreResult.scored} candidates from this import against{" "}
                <span className="font-medium">{selectedJob.title}</span>.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href={`/accounts/${accountId}/assessments/${selectedJob.id}?importId=${result.importBatchId}`}
                  className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
                >
                  View this import&apos;s assessment
                </Link>
                <Link
                  href={`/accounts/${accountId}/assessments`}
                  className="rounded border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700"
                >
                  All assessments
                </Link>
              </div>
            </div>
          )}

          <div className="rounded-lg border bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-medium">Candidates from this load</h3>
              <Link
                href={`/accounts/${accountId}/candidates`}
                className="text-sm text-blue-700 underline"
              >
                See all candidates
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {result.insertedCandidates.map((candidate) => (
                <Link
                  key={candidate.accountCandidateId}
                  href={`/accounts/${accountId}/candidates/${candidate.accountCandidateId}`}
                  className="rounded border bg-slate-50 p-3 hover:bg-white hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-slate-900">
                      {candidate.fullName}
                    </div>
                    <div className="flex items-center gap-1">
                      {candidate.matchStrength === "weak_review" && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-800">
                          review
                        </span>
                      )}
                      {candidate.matchStrength === "strong" && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-medium uppercase text-blue-800">
                          existing
                        </span>
                      )}
                      <ImportStatusPill value={candidate.importStatus} />
                    </div>
                  </div>
                  <div className="text-sm text-slate-600">
                    {candidate.currentTitle ?? candidate.email ?? "Imported candidate"}
                  </div>
                  <div className="text-xs text-slate-500">
                    {candidate.location ?? "Location not provided"}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
