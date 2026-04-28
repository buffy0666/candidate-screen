"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type DocumentType = "resume" | "linkedin_text" | "bio_text";
type ReplaceMode = "keep_new" | "replace_current";

export function ResumeUpload({
  candidateId,
  hasCurrentResume,
}: {
  candidateId: string;
  // Drives whether the Resume flow asks "keep new vs replace existing".
  // If false the upload is the candidate's first resume and goes straight
  // through as the new current.
  hasCurrentResume: boolean;
}) {
  const router = useRouter();
  const [docType, setDocType] = useState<DocumentType>("resume");
  const [file, setFile] = useState<File | null>(null);
  const [replaceMode, setReplaceMode] = useState<ReplaceMode>(
    hasCurrentResume ? "keep_new" : "keep_new",
  );
  const [topic, setTopic] = useState("");
  const [receivedAt, setReceivedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFile(null);
    setTopic("");
    setReceivedAt("");
    setError(null);
  }

  async function onUpload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("candidateId", candidateId);
    fd.append("documentType", docType);
    if (docType === "resume") {
      fd.append(
        "replaceMode",
        hasCurrentResume ? replaceMode : "keep_new",
      );
      if (topic.trim()) fd.append("topic", topic.trim());
      if (receivedAt) fd.append("receivedAt", receivedAt);
    }
    try {
      const res = await fetch("/api/resume/upload", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const accept =
    docType === "resume"
      ? ".pdf,.html,.htm,.txt,application/pdf,text/html,text/plain"
      : ".txt,.html,.htm,text/plain,text/html";

  return (
    <div className="mt-3 space-y-3 rounded-md border bg-slate-50/50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-700">Document type:</span>
        <DocTypeRadio
          value="resume"
          current={docType}
          onChange={setDocType}
          label="Resume"
        />
        <DocTypeRadio
          value="linkedin_text"
          current={docType}
          onChange={setDocType}
          label="LinkedIn / Bio TXT"
        />
      </div>

      {docType === "resume" && hasCurrentResume && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">When uploaded:</span>
          <ReplaceRadio
            value="keep_new"
            current={replaceMode}
            onChange={setReplaceMode}
            label="Keep as new version"
          />
          <ReplaceRadio
            value="replace_current"
            current={replaceMode}
            onChange={setReplaceMode}
            label="Replace existing current"
          />
        </div>
      )}

      {docType === "resume" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="block text-xs font-medium text-slate-600">
              Received date
            </span>
            <input
              type="date"
              value={receivedAt}
              onChange={(e) => setReceivedAt(e.target.value)}
              className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="block text-xs font-medium text-slate-600">
              Topic / target position
            </span>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Director of Product, Acme"
              className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept={accept}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          disabled={busy}
          className="text-sm"
        />
        <button
          type="button"
          onClick={onUpload}
          disabled={!file || busy}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Upload"}
        </button>
      </div>

      <p className="text-xs text-slate-500">
        {docType === "resume"
          ? "Resume uploads are stored as a real document with received date and topic. PDFs use OCR fallback for scanned files."
          : "LinkedIn / Bio TXT uploads enrich the candidate's structured profile fields. They are not treated as the primary resume artifact."}
      </p>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

function DocTypeRadio({
  value,
  current,
  onChange,
  label,
}: {
  value: DocumentType;
  current: DocumentType;
  onChange: (next: DocumentType) => void;
  label: string;
}) {
  const active = value === current;
  return (
    <button
      type="button"
      onClick={() => onChange(value)}
      className={
        "rounded-full border px-3 py-1 text-xs font-medium transition " +
        (active
          ? "border-slate-900 bg-slate-900 text-white"
          : "border-slate-300 bg-white text-slate-700 hover:border-slate-400")
      }
    >
      {label}
    </button>
  );
}

function ReplaceRadio({
  value,
  current,
  onChange,
  label,
}: {
  value: ReplaceMode;
  current: ReplaceMode;
  onChange: (next: ReplaceMode) => void;
  label: string;
}) {
  const active = value === current;
  return (
    <label
      className={
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs cursor-pointer " +
        (active
          ? "border-slate-900 bg-slate-100 text-slate-900"
          : "border-slate-300 bg-white text-slate-700")
      }
    >
      <input
        type="radio"
        name="replace-mode"
        value={value}
        checked={active}
        onChange={() => onChange(value)}
        className="h-3 w-3"
      />
      <span>{label}</span>
    </label>
  );
}
