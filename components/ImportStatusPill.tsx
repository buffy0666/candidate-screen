import type { ImportStatusValue } from "@/lib/import/commit";

const LABEL: Record<ImportStatusValue, string> = {
  complete: "Complete",
  needs_qc: "Needs QC",
  needs_update: "Needs Update",
};

const CLASS: Record<ImportStatusValue, string> = {
  complete: "border-emerald-200 bg-emerald-50 text-emerald-700",
  needs_qc: "border-amber-200 bg-amber-50 text-amber-800",
  needs_update: "border-rose-200 bg-rose-50 text-rose-700",
};

export function ImportStatusPill({ value }: { value: ImportStatusValue }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${CLASS[value]}`}
    >
      {LABEL[value]}
    </span>
  );
}
