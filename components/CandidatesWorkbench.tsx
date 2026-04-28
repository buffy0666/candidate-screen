"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { ImportStatusPill } from "@/components/ImportStatusPill";
import type { ImportStatusValue } from "@/lib/import/commit";

export type CandidateWorkbenchRow = {
  acId: string;
  candidateId: string;
  fullName: string | null;
  currentTitle: string | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  yearsExperience: string | number | null;
  status: string;
  outreachState: string;
  submissionState: string;
  importStatus: ImportStatusValue;
  recruiterEmail: string | null;
  latestDocumentType: "resume" | "linkedin_text" | "bio_text" | null;
  latestExtractionStatus: string | null;
  latestTopic: string | null;
  latestReceivedAt: string | null;
  hasCurrentResume: boolean;
  lastUpdatedAt: string | null;
};

type Props = {
  accountId: string;
  accountName: string;
  totalCount: number;
  rows: CandidateWorkbenchRow[];
};

type ColumnKey =
  | "name"
  | "currentTitle"
  | "location"
  | "yearsExperience"
  | "status"
  | "importStatus"
  | "recruiter"
  | "outreachState"
  | "submissionState"
  | "latestDocumentType"
  | "hasCurrentResume"
  | "latestExtractionStatus"
  | "latestTopic"
  | "latestReceivedAt"
  | "lastUpdatedAt"
  | "email"
  | "phone"
  | "linkedinUrl";

const DEFAULT_COLUMNS: ColumnKey[] = [
  "name",
  "currentTitle",
  "location",
  "status",
  "importStatus",
  "recruiter",
  "latestDocumentType",
  "hasCurrentResume",
  "latestExtractionStatus",
  "lastUpdatedAt",
];

const IMPORT_STATUS_OPTIONS: Array<{ value: ImportStatusValue; label: string }> = [
  { value: "complete", label: "Complete" },
  { value: "needs_qc", label: "Needs QC" },
  { value: "needs_update", label: "Needs Update" },
];

const STATUS_CLASS: Record<string, string> = {
  new: "bg-slate-100 text-slate-700 border-slate-200",
  sourced: "bg-blue-50 text-blue-700 border-blue-100",
  screening: "bg-amber-50 text-amber-800 border-amber-100",
  submitted: "bg-violet-50 text-violet-700 border-violet-100",
  placed: "bg-emerald-50 text-emerald-700 border-emerald-100",
  rejected: "bg-rose-50 text-rose-700 border-rose-100",
  archived: "bg-slate-50 text-slate-500 border-slate-200",
};

const DOC_TYPE_CLASS: Record<string, string> = {
  resume: "bg-slate-100 text-slate-700 border-slate-200",
  linkedin_text: "bg-sky-50 text-sky-700 border-sky-100",
  bio_text: "bg-purple-50 text-purple-700 border-purple-100",
};

const EXTRACTION_CLASS: Record<string, string> = {
  pending: "bg-slate-100 text-slate-700 border-slate-200",
  complete: "bg-emerald-50 text-emerald-700 border-emerald-100",
  failed: "bg-rose-50 text-rose-700 border-rose-100",
};

const YES_NO_CLASS: Record<string, string> = {
  yes: "bg-emerald-50 text-emerald-700 border-emerald-100",
  no: "bg-amber-50 text-amber-800 border-amber-100",
};

const COLUMN_DEFS: Array<{ key: ColumnKey; label: string }> = [
  { key: "name", label: "Candidate" },
  { key: "currentTitle", label: "Title" },
  { key: "location", label: "Location" },
  { key: "yearsExperience", label: "Years" },
  { key: "status", label: "Status" },
  { key: "importStatus", label: "Import status" },
  { key: "recruiter", label: "Recruiter" },
  { key: "outreachState", label: "Outreach" },
  { key: "submissionState", label: "Submission" },
  { key: "latestDocumentType", label: "Latest doc" },
  { key: "hasCurrentResume", label: "Current resume" },
  { key: "latestExtractionStatus", label: "Extraction" },
  { key: "latestTopic", label: "Topic / position" },
  { key: "latestReceivedAt", label: "Received" },
  { key: "lastUpdatedAt", label: "Updated" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "linkedinUrl", label: "LinkedIn" },
];

export function CandidatesWorkbench({
  accountId,
  accountName,
  totalCount,
  rows: initialRows,
}: Props) {
  const [rows, setRows] = useState(initialRows);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [importStatusFilter, setImportStatusFilter] = useState("all");
  const [recruiterFilter, setRecruiterFilter] = useState("all");
  const [documentFilter, setDocumentFilter] = useState("all");
  const [extractionFilter, setExtractionFilter] = useState("all");
  const [attentionFilter, setAttentionFilter] = useState<"all" | "needs_attention" | "ready">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkImportStatus, setBulkImportStatus] = useState<ImportStatusValue>("needs_qc");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setRows(initialRows);
  }, [initialRows]);

  useEffect(() => {
    const key = `candidate-screen:candidates-columns:${accountId}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      const next = parsed.filter((value): value is ColumnKey =>
        COLUMN_DEFS.some((col) => col.key === value),
      );
      if (next.length) setVisibleColumns(next);
    } catch {
      // ignore bad local state
    }
  }, [accountId]);

  useEffect(() => {
    const key = `candidate-screen:candidates-columns:${accountId}`;
    window.localStorage.setItem(key, JSON.stringify(visibleColumns));
  }, [accountId, visibleColumns]);

  useEffect(() => {
    const valid = new Set(rows.map((row) => row.acId));
    setSelectedIds((current) => current.filter((id) => valid.has(id)));
  }, [rows]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const recruiterOptions = useMemo(
    () => sortValues(rows.map((row) => row.recruiterEmail).filter(Boolean) as string[]),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) => {
      const needsAttention =
        row.importStatus !== "complete" ||
        row.latestExtractionStatus === "failed" ||
        !row.hasCurrentResume;

      if (attentionFilter === "needs_attention" && !needsAttention) return false;
      if (attentionFilter === "ready" && needsAttention) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (importStatusFilter !== "all" && row.importStatus !== importStatusFilter) return false;
      if (recruiterFilter !== "all" && (row.recruiterEmail ?? "—") !== recruiterFilter) return false;
      if (documentFilter !== "all" && (row.latestDocumentType ?? "none") !== documentFilter) return false;
      if (extractionFilter !== "all" && (row.latestExtractionStatus ?? "none") !== extractionFilter) return false;
      if (!needle) return true;

      const haystack = [
        row.fullName,
        row.currentTitle,
        row.location,
        row.email,
        row.phone,
        row.linkedinUrl,
        row.recruiterEmail,
        row.latestTopic,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(needle);
    });
  }, [
    attentionFilter,
    documentFilter,
    extractionFilter,
    importStatusFilter,
    recruiterFilter,
    rows,
    search,
    statusFilter,
  ]);

  const visibleSelectedCount = filteredRows.filter((row) => selectedIdSet.has(row.acId)).length;
  const visibleAttentionCount = filteredRows.filter(
    (row) => row.importStatus !== "complete" || row.latestExtractionStatus === "failed" || !row.hasCurrentResume,
  ).length;

  function toggleColumn(key: ColumnKey) {
    setVisibleColumns((current) => {
      if (current.includes(key)) {
        if (current.length === 1) return current;
        return current.filter((value) => value !== key);
      }
      const order = COLUMN_DEFS.map((col) => col.key);
      return [...current, key].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    });
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setImportStatusFilter("all");
    setRecruiterFilter("all");
    setDocumentFilter("all");
    setExtractionFilter("all");
    setAttentionFilter("all");
  }

  function toggleAllVisible(checked: boolean) {
    if (checked) {
      setSelectedIds(Array.from(new Set([...selectedIds, ...filteredRows.map((row) => row.acId)])));
      return;
    }
    const visible = new Set(filteredRows.map((row) => row.acId));
    setSelectedIds((current) => current.filter((id) => !visible.has(id)));
  }

  function toggleRow(acId: string, checked: boolean) {
    setSelectedIds((current) => {
      if (checked) return Array.from(new Set([...current, acId]));
      return current.filter((id) => id !== acId);
    });
  }

  function applyBulkImportStatus() {
    if (!selectedIds.length) return;
    setError(null);
    const targetIds = [...selectedIds];
    startTransition(async () => {
      const res = await fetch(`/api/accounts/${accountId}/candidates/bulk-import-status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ acIds: targetIds, importStatus: bulkImportStatus }),
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      const stamp = new Date().toISOString();
      const targetSet = new Set(targetIds);
      setRows((current) =>
        current.map((row) =>
          targetSet.has(row.acId)
            ? { ...row, importStatus: bulkImportStatus, lastUpdatedAt: stamp }
            : row,
        ),
      );
      setSelectedIds([]);
    });
  }

  const allVisibleSelected = filteredRows.length > 0 && visibleSelectedCount === filteredRows.length;

  return (
    <>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="sm:col-span-2 xl:col-span-2">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                Search
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, title, email, location, LinkedIn..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-slate-500"
              />
            </label>
            <FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter} options={sortValues(rows.map((row) => row.status))} />
            <FilterSelect
              label="Import status"
              value={importStatusFilter}
              onChange={setImportStatusFilter}
              options={IMPORT_STATUS_OPTIONS.map((item) => item.value)}
              format={formatEnum}
            />
            <FilterSelect label="Recruiter" value={recruiterFilter} onChange={setRecruiterFilter} options={["—", ...recruiterOptions]} />
            <FilterSelect
              label="Latest doc"
              value={documentFilter}
              onChange={setDocumentFilter}
              options={["resume", "linkedin_text", "bio_text", "none"]}
              format={formatDocumentType}
            />
            <FilterSelect
              label="Extraction"
              value={extractionFilter}
              onChange={setExtractionFilter}
              options={["complete", "pending", "failed", "none"]}
              format={formatEnum}
            />
            <FilterSelect
              label="Attention"
              value={attentionFilter}
              onChange={(value) => setAttentionFilter(value as "all" | "needs_attention" | "ready")}
              options={["needs_attention", "ready"]}
              format={(value) => (value === "needs_attention" ? "Needs attention" : "Ready")}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            <details className="group relative">
              <summary className="cursor-pointer list-none rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
                Columns ({visibleColumns.length})
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Visible columns
                  </div>
                  <button
                    type="button"
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    onClick={() => setVisibleColumns(DEFAULT_COLUMNS)}
                  >
                    Reset
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {COLUMN_DEFS.map((column) => (
                    <label key={column.key} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={visibleColumns.includes(column.key)}
                        onChange={() => toggleColumn(column.key)}
                      />
                      <span>{column.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </details>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Clear filters
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <SummaryChip label="Total" value={String(totalCount)} />
          <SummaryChip label="Visible" value={String(filteredRows.length)} />
          <SummaryChip label="Selected" value={String(selectedIds.length)} />
          <SummaryChip label="Needs attention" value={String(visibleAttentionCount)} tone="amber" />
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="text-sm font-medium text-slate-900">Selection + edit</div>
              <p className="text-xs text-slate-500">
                Select rows, then bulk update Import Status without opening each profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkImportStatus}
                onChange={(e) => setBulkImportStatus(e.target.value as ImportStatusValue)}
                disabled={pending || !selectedIds.length}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {IMPORT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={pending || !selectedIds.length}
                onClick={applyBulkImportStatus}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {pending ? "Updating..." : `Apply to ${selectedIds.length || 0} selected`}
              </button>
              {!!selectedIds.length && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Clear selection
                </button>
              )}
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    aria-label="Select all visible rows"
                    onChange={(e) => toggleAllVisible(e.target.checked)}
                  />
                </th>
                {visibleColumns.map((key) => (
                  <th key={key} className="px-5 py-3 whitespace-nowrap">
                    {COLUMN_DEFS.find((column) => column.key === key)?.label ?? key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr key={row.acId} className="transition hover:bg-slate-50/60">
                  <td className="px-4 py-3 align-top">
                    <input
                      type="checkbox"
                      checked={selectedIdSet.has(row.acId)}
                      aria-label={`Select ${row.fullName ?? "candidate"}`}
                      onChange={(e) => toggleRow(row.acId, e.target.checked)}
                    />
                  </td>
                  {visibleColumns.map((key) => (
                    <td key={key} className="px-5 py-3 align-top text-slate-700">
                      {renderCell({ row, key, accountId, accountName })}
                    </td>
                  ))}
                </tr>
              ))}
              {!filteredRows.length && (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="px-5 py-12 text-center text-sm text-slate-500">
                    No candidates match these filters. Try clearing filters or{" "}
                    <Link
                      href={`/accounts/${accountId}/imports/new`}
                      className="font-medium text-slate-800 underline-offset-2 hover:underline"
                    >
                      import more candidates
                    </Link>
                    .
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function renderCell({
  row,
  key,
  accountId,
}: {
  row: CandidateWorkbenchRow;
  key: ColumnKey;
  accountId: string;
  accountName: string;
}) {
  switch (key) {
    case "name":
      return (
        <div className="min-w-[220px]">
          <Link
            className="font-medium text-slate-900 hover:text-slate-700"
            href={`/accounts/${accountId}/candidates/${row.acId}`}
          >
            {row.fullName ?? "(no name)"}
          </Link>
          <div className="mt-1 text-xs text-slate-500">Open candidate record</div>
        </div>
      );
    case "currentTitle":
      return row.currentTitle ?? "—";
    case "location":
      return row.location ?? "—";
    case "yearsExperience":
      return row.yearsExperience ?? "—";
    case "status":
      return <Pill text={formatEnum(row.status)} tone={STATUS_CLASS[row.status]} />;
    case "importStatus":
      return <ImportStatusPill value={row.importStatus} />;
    case "recruiter":
      return row.recruiterEmail ?? "—";
    case "outreachState":
      return <Pill text={formatEnum(row.outreachState)} tone="bg-slate-100 text-slate-700 border-slate-200" />;
    case "submissionState":
      return <Pill text={formatEnum(row.submissionState)} tone="bg-slate-100 text-slate-700 border-slate-200" />;
    case "latestDocumentType":
      return row.latestDocumentType ? (
        <Pill
          text={formatDocumentType(row.latestDocumentType)}
          tone={DOC_TYPE_CLASS[row.latestDocumentType] ?? "bg-slate-100 text-slate-700 border-slate-200"}
        />
      ) : (
        "—"
      );
    case "hasCurrentResume":
      return (
        <Pill
          text={row.hasCurrentResume ? "Yes" : "No"}
          tone={row.hasCurrentResume ? YES_NO_CLASS.yes : YES_NO_CLASS.no}
        />
      );
    case "latestExtractionStatus":
      return row.latestExtractionStatus ? (
        <Pill
          text={formatEnum(row.latestExtractionStatus)}
          tone={EXTRACTION_CLASS[row.latestExtractionStatus] ?? "bg-slate-100 text-slate-700 border-slate-200"}
        />
      ) : (
        "—"
      );
    case "latestTopic":
      return row.latestTopic ?? "—";
    case "latestReceivedAt":
      return formatDate(row.latestReceivedAt);
    case "lastUpdatedAt":
      return formatDate(row.lastUpdatedAt);
    case "email":
      return row.email ?? "—";
    case "phone":
      return row.phone ?? "—";
    case "linkedinUrl":
      return row.linkedinUrl ? (
        <a
          href={row.linkedinUrl}
          target="_blank"
          rel="noreferrer"
          className="line-clamp-2 text-blue-700 hover:underline"
        >
          {row.linkedinUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </a>
      ) : (
        "—"
      );
    default:
      return "—";
  }
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  format,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  format?: (value: string) => string;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      >
        <option value="all">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {format ? format(option) : option}
          </option>
        ))}
      </select>
    </label>
  );
}

function SummaryChip({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: "slate" | "amber";
}) {
  const cls =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 ${cls}`}>
      <span className="font-medium">{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
    </span>
  );
}

function Pill({ text, tone }: { text: string; tone: string }) {
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {text}
    </span>
  );
}

function formatEnum(value: string) {
  return value.replace(/_/g, " ");
}

function formatDocumentType(value: string) {
  if (value === "linkedin_text") return "LinkedIn / Bio TXT";
  if (value === "bio_text") return "Bio TXT";
  if (value === "resume") return "Resume";
  if (value === "none") return "No documents";
  return formatEnum(value);
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function sortValues(values: string[]) {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}
