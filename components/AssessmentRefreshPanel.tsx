"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AssessmentRefreshPanel({
  accountId,
  jobDescriptionId,
  importBatchId,
  candidateIds,
  candidateCount,
  assessedCount,
  staleCount,
  missingCount,
  lastRunLabel,
}: {
  accountId: string;
  jobDescriptionId: string;
  importBatchId?: string;
  candidateIds?: string[];
  candidateCount: number;
  assessedCount: number;
  staleCount: number;
  missingCount: number;
  lastRunLabel: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const needsRefreshCount = staleCount + missingCount;
  const canRun = candidateCount > 0;
  const buttonLabel = !candidateCount
    ? "No candidates to score"
    : assessedCount > 0
      ? "Rerun and rerank"
      : "Run assessment now";

  let summary = "Use the latest candidate information to refresh rankings.";
  if (!candidateCount) {
    summary = "There are no candidates in this scope yet.";
  } else if (!assessedCount) {
    summary = "This assessment has not been run for these candidates yet.";
  } else if (needsRefreshCount > 0) {
    const parts: string[] = [];
    if (staleCount > 0) {
      parts.push(
        `${staleCount} candidate${staleCount === 1 ? " has" : "s have"} newer profile data`,
      );
    }
    if (missingCount > 0) {
      parts.push(
        `${missingCount} candidate${missingCount === 1 ? " has" : "s have"} not been scored yet`,
      );
    }
    summary = `${parts.join(" and ")}. Rerun to refresh rankings based on the latest information.`;
  }

  async function onClick() {
    if (!canRun) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    const res = await fetch(`/api/accounts/${accountId}/score/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobDescriptionId,
        scope: importBatchId ? "selected" : "all",
        candidateIds: importBatchId ? candidateIds : undefined,
        importBatchId: importBatchId ?? undefined,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = await res.json();
    setMsg(
      assessedCount > 0
        ? `Refreshed ${data.scored} candidate${data.scored === 1 ? "" : "s"}.`
        : `Scored ${data.scored} candidate${data.scored === 1 ? "" : "s"}.`,
    );
    router.refresh();
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Assessment freshness
            </h2>
            {needsRefreshCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                New information available
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600">{summary}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>{candidateCount} candidates in scope</span>
            <span>{assessedCount} currently ranked</span>
            {lastRunLabel && <span>Last run {lastRunLabel}</span>}
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 lg:items-end">
          <button
            type="button"
            disabled={busy || !canRun}
            onClick={onClick}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? (assessedCount > 0 ? "Refreshing…" : "Scoring…") : buttonLabel}
          </button>
          {msg && <span className="text-sm text-green-700">{msg}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </div>
    </section>
  );
}
