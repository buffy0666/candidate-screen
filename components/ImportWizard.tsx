"use client";

import Link from "next/link";
import { useState } from "react";
import { CANONICAL_FIELDS, type CanonicalField } from "@/lib/import/columnMap";

type PreviewResponse = {
  headers: string[];
  rows: Record<string, string>[];
  suggestedMap: Record<string, CanonicalField>;
};

type CommitResponse = {
  importId: string;
  insertedIds: string[];
  insertedCandidates: Array<{
    id: string;
    fullName: string;
    currentTitle: string | null;
    email: string | null;
    location: string | null;
  }>;
  errors: Array<unknown>;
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

export function ImportWizard({ jobs }: { jobs: JobOption[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, CanonicalField | "">>({});
  const [committing, setCommitting] = useState(false);
  const [result, setResult] = useState<CommitResponse | null>(null);
  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id ?? "");
  const [scoring, setScoring] = useState(false);
  const [scoreResult, setScoreResult] = useState<ScoreResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onPreview() {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/import/preview", { method: "POST", body: fd });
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
    const res = await fetch("/api/import/commit", {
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

  async function onRunAssessment() {
    if (!result || !selectedJobId) return;
    setScoring(true);
    setError(null);
    const res = await fetch("/api/score/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobDescriptionId: selectedJobId,
        scope: "selected",
        candidateIds: result.insertedIds,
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
        <label className="block text-sm font-medium">Upload file</label>
        <input
          type="file"
          accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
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
      </div>

      {preview && (
        <div className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Map columns</h2>
          <p className="text-sm text-slate-600">
            {preview.rows.length} rows detected. Map each source column to a
            canonical field (or leave blank to skip).
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {preview.headers.map((h) => (
              <div key={h} className="flex items-center gap-2">
                <code className="text-sm text-slate-700 flex-1">{h}</code>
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
            {committing ? "Importing…" : "Import"}
          </button>
        </div>
      )}

      {result && (
        <div className="space-y-4 rounded-lg border border-green-200 bg-green-50 p-4">
          <div>
            <p className="text-sm font-medium text-green-900">
              Step 1 complete. Imported {result.insertedIds.length} candidates.
            </p>
            <p className="mt-1 text-sm text-green-800">
              {result.errors.length} row issues were logged. Next, pick the job description you want this batch assessed against.
            </p>
          </div>

          <div className="rounded-lg border bg-white p-4">
            <h3 className="font-medium">Step 2, select the job description</h3>
            {!jobs.length ? (
              <div className="mt-3 space-y-3 text-sm text-slate-700">
                <p>
                  There are no job descriptions yet, so this workflow cannot continue until you add one.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/jobs/new"
                    className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
                  >
                    Create job description
                  </Link>
                  <Link
                    href="/jobs"
                    className="rounded border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700"
                  >
                    Go to jobs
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
                  <Link
                    href="/jobs/new"
                    className="rounded border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700"
                  >
                    Create another JD
                  </Link>
                </div>
              </div>
            )}
          </div>

          {scoreResult && selectedJob && (
            <div className="rounded-lg border bg-white p-4">
              <h3 className="font-medium">Step 3, assessment ready</h3>
              <p className="mt-1 text-sm text-slate-700">
                Scored {scoreResult.scored} candidates from this import against <span className="font-medium">{selectedJob.title}</span>.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href={`/assessments/${selectedJob.id}?importId=${result.importId}`}
                  className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
                >
                  View this import’s assessment
                </Link>
                <Link
                  href="/assessments"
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
                href="/candidates"
                className="text-sm text-blue-700 underline"
              >
                See all candidates
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {result.insertedCandidates.map((candidate) => (
                <Link
                  key={candidate.id}
                  href={`/candidates/${candidate.id}`}
                  className="rounded border bg-slate-50 p-3 hover:bg-white hover:shadow-sm"
                >
                  <div className="font-medium text-slate-900">{candidate.fullName}</div>
                  <div className="text-sm text-slate-600">
                    {candidate.currentTitle ?? candidate.email ?? "Imported candidate"}
                  </div>
                  <div className="text-xs text-slate-500">{candidate.location ?? "Location not provided"}</div>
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
