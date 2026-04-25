"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type AccountEdit = {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  notes: string | null;
};

export function AccountEditForm({ account }: { account: AccountEdit }) {
  const router = useRouter();
  const [name, setName] = useState(account.name);
  const [slug, setSlug] = useState(account.slug);
  const [domain, setDomain] = useState(account.domain ?? "");
  const [notes, setNotes] = useState(account.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty =
    name !== account.name ||
    slug !== account.slug ||
    (domain || null) !== (account.domain ?? null) ||
    (notes || null) !== (account.notes ?? null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await fetch(`/api/admin/accounts/${account.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        slug,
        domain: domain || null,
        notes: notes || null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <label className="block text-sm font-medium">Name</label>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Slug</label>
        <input
          required
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          pattern="[a-z0-9\-]+"
          className="mt-1 w-full rounded border px-3 py-2 font-mono text-sm"
        />
        <p className="mt-1 text-xs text-slate-500">
          URLs keyed on this slug (imports, JDs) continue to resolve via the
          account id, so renaming is safe.
        </p>
      </div>
      <div>
        <label className="block text-sm font-medium">Domain (optional)</label>
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="acme.com"
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label className="block text-sm font-medium">Notes (optional)</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded border px-3 py-2 text-sm"
        />
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || !dirty}
          className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
        {saved && <span className="text-xs text-green-700">Saved.</span>}
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </form>
  );
}
