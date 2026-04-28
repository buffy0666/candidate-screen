"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ScoringFactorDefinition } from "@/lib/db/schema";

type RulesEditorProps = {
  accountId: string;
  initialMethodology: string;
  initialFactors: ScoringFactorDefinition[];
};

function normalizeKey(label: string) {
  const cleaned = label
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!cleaned.length) return "factor";
  return cleaned
    .map((part, index) => {
      const lower = part.toLowerCase();
      return index === 0 ? lower : `${lower[0]?.toUpperCase() ?? ""}${lower.slice(1)}`;
    })
    .join("");
}

export function RulesEditor({
  accountId,
  initialMethodology,
  initialFactors,
}: RulesEditorProps) {
  const router = useRouter();
  const [methodology, setMethodology] = useState(initialMethodology);
  const [factors, setFactors] = useState(initialFactors);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const totalWeight = useMemo(
    () => factors.reduce((sum, factor) => sum + Number(factor.weight || 0), 0),
    [factors],
  );

  function updateFactor(index: number, next: Partial<ScoringFactorDefinition>) {
    setFactors((current) =>
      current.map((factor, i) => {
        if (i !== index) return factor;
        const updated = { ...factor, ...next };
        if (next.label !== undefined && (!factor.key || factor.key === normalizeKey(factor.label))) {
          updated.key = normalizeKey(next.label);
        }
        return updated;
      }),
    );
  }

  function addFactor() {
    setFactors((current) => [
      ...current,
      {
        key: `factor${current.length + 1}`,
        label: "",
        weight: 0,
        description: "",
      },
    ]);
  }

  function removeFactor(index: number) {
    setFactors((current) => current.filter((_, i) => i !== index));
  }

  function save() {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await fetch(`/api/accounts/${accountId}/rules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ methodology, factors }),
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      setSuccess("Rules saved.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Methodology</h2>
            <p className="mt-1 text-sm text-slate-600">
              Recruiter-facing explanation of how scoring works for this account.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            Total weight: <span className="font-semibold">{totalWeight}</span>
            {totalWeight !== 100 && (
              <span className="ml-2 text-rose-600">Must equal 100</span>
            )}
          </div>
        </div>
        <textarea
          value={methodology}
          onChange={(e) => setMethodology(e.target.value)}
          rows={5}
          className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Factors</h2>
            <p className="mt-1 text-sm text-slate-600">
              Add, remove, and reweight factors. The warning stays on until the weights total 100.
            </p>
          </div>
          <button
            type="button"
            onClick={addFactor}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
          >
            Add factor
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {factors.map((factor, index) => (
            <div key={`${factor.key}-${index}`} className="rounded-lg border border-slate-200 p-4">
              <div className="grid gap-4 lg:grid-cols-[1.2fr_0.3fr]">
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Label
                    </span>
                    <input
                      value={factor.label}
                      onChange={(e) => updateFactor(index, { label: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Weight
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={factor.weight}
                      onChange={(e) => updateFactor(index, { weight: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <div className="flex items-end justify-end">
                  <button
                    type="button"
                    onClick={() => removeFactor(index)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
              <div className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">
                Key: <span className="font-mono">{factor.key || normalizeKey(factor.label)}</span>
              </div>
              <label className="mt-3 block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Description
                </span>
                <textarea
                  value={factor.description}
                  onChange={(e) => updateFactor(index, { description: e.target.value })}
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
          ))}
        </div>

        {(error || success) && (
          <div className="mt-4 text-sm">
            {error && <p className="text-rose-600">{error}</p>}
            {success && <p className="text-emerald-600">{success}</p>}
          </div>
        )}

        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={pending || totalWeight !== 100}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Saving..." : "Save rules"}
          </button>
          <span className="text-sm text-slate-500">
            Scoring runs will use these rules after you save.
          </span>
        </div>
      </section>
    </div>
  );
}
