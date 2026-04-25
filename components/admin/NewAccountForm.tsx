"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function NewAccountForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        slug,
        domain: domain || null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const data = await res.json();
    router.push(`/admin/accounts/${data.id}`);
  }

  function autoSlug(value: string) {
    setName(value);
    if (!slug) {
      setSlug(
        value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 40),
      );
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 max-w-lg space-y-3">
      <div>
        <label className="block text-sm font-medium">Name</label>
        <input
          required
          value={name}
          onChange={(e) => autoSlug(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Slug</label>
        <input
          required
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2 font-mono text-sm"
          pattern="[a-z0-9\-]+"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Domain (optional)</label>
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
          placeholder="acme.com"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {busy ? "Creating…" : "Create account"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
