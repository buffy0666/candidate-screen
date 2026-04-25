"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function JobForm({ accountId }: { accountId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/accounts/${accountId}/jds`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, company: company || null, rawText: text }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = await res.json();
    router.push(`/accounts/${accountId}/jds/${data.id}`);
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-3">
      <div>
        <label className="block text-sm font-medium">Title</label>
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Company (optional)</label>
        <input
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Job description</label>
        <textarea
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={18}
          className="mt-1 w-full rounded border px-3 py-2 font-mono text-sm"
          placeholder="Paste the full JD here…"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save JD"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
