"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ImportStatusValue } from "@/lib/import/commit";

const OPTIONS: Array<{ value: ImportStatusValue; label: string }> = [
  { value: "complete", label: "Complete" },
  { value: "needs_qc", label: "Needs QC" },
  { value: "needs_update", label: "Needs Update" },
];

export function ImportStatusSelect({
  accountId,
  acId,
  initialValue,
}: {
  accountId: string;
  acId: string;
  initialValue: ImportStatusValue;
}) {
  const [value, setValue] = useState<ImportStatusValue>(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onChange(next: ImportStatusValue) {
    const previous = value;
    setValue(next);
    setError(null);
    start(async () => {
      const res = await fetch(
        `/api/accounts/${accountId}/candidates/${acId}/import-status`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ importStatus: next }),
        },
      );
      if (!res.ok) {
        setError(await res.text());
        setValue(previous);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ImportStatusValue)}
        disabled={pending}
        className="rounded border px-2 py-1 text-sm"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && (
        <p className="mt-1 text-xs text-rose-600">{error}</p>
      )}
    </div>
  );
}
