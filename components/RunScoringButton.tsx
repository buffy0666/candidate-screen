"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RunScoringButton({
  accountId,
  jobDescriptionId,
}: {
  accountId: string;
  jobDescriptionId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setError(null);
    setMsg(null);
    const res = await fetch(`/api/accounts/${accountId}/score/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobDescriptionId, scope: "all" }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = await res.json();
    setMsg(`Scored ${data.scored} candidates.`);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {busy ? "Scoring…" : "Score all candidates in this account"}
      </button>
      {msg && <span className="text-sm text-green-700">{msg}</span>}
      {error && <span className="text-sm text-red-600">{error}</span>}
    </div>
  );
}
