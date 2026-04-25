"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Side = { id: string; label: string };

export function MergeSuggestionActions({
  suggestionId,
  candidateA,
  candidateB,
}: {
  suggestionId: string;
  candidateA: Side;
  candidateB: Side;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"dismiss" | "merge" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keepId, setKeepId] = useState<string>(candidateA.id);
  const [confirming, setConfirming] = useState(false);

  async function dismiss() {
    setPending("dismiss");
    setError(null);
    const res = await fetch(
      `/api/admin/merges/${suggestionId}/dismiss`,
      { method: "POST" },
    );
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  async function merge() {
    setPending("merge");
    setError(null);
    const res = await fetch(`/api/admin/merges/${suggestionId}/merge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ keepId }),
    });
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  const drop = keepId === candidateA.id ? candidateB : candidateA;
  const keep = keepId === candidateA.id ? candidateA : candidateB;

  return (
    <div className="mt-3 space-y-2 rounded border bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="font-medium">Keep:</label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={`keep-${suggestionId}`}
            checked={keepId === candidateA.id}
            onChange={() => setKeepId(candidateA.id)}
          />
          {candidateA.label}
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={`keep-${suggestionId}`}
            checked={keepId === candidateB.id}
            onChange={() => setKeepId(candidateB.id)}
          />
          {candidateB.label}
        </label>
      </div>

      {!confirming ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={pending !== null}
            className="rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-50"
          >
            Merge…
          </button>
          <button
            type="button"
            onClick={dismiss}
            disabled={pending !== null}
            className="rounded border px-3 py-1 text-sm text-slate-700 hover:bg-white disabled:opacity-50"
          >
            {pending === "dismiss" ? "Dismissing…" : "Dismiss"}
          </button>
        </div>
      ) : (
        <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm">
          <p className="text-amber-900">
            This will permanently merge <strong>{drop.label}</strong> into{" "}
            <strong>{keep.label}</strong>. Identifiers, resumes, assessments,
            and per-account context will move to the surviving record.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={merge}
              disabled={pending !== null}
              className="rounded bg-amber-700 px-3 py-1 text-white disabled:opacity-50"
            >
              {pending === "merge" ? "Merging…" : "Yes, merge"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending !== null}
              className="rounded border border-amber-300 px-3 py-1 text-amber-900 hover:bg-white disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
