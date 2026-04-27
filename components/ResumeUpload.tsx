"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ResumeUpload({ candidateId }: { candidateId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("candidateId", candidateId);
    const res = await fetch("/api/resume/upload", { method: "POST", body: fd });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-2">
      <input
        type="file"
        accept=".pdf,.html,.htm,.txt,application/pdf,text/html,text/plain"
        onChange={onChange}
        disabled={busy}
        className="text-sm"
      />
      <p className="mt-1 text-xs text-slate-500">
        Accepts PDF, HTML, or plain text (.txt). Text PDFs are extracted
        directly, and scanned PDFs fall back to local OCR automatically. For
        LinkedIn profiles, copy the full page as text and upload — we&apos;ll
        extract structured sections automatically.
      </p>
      {busy && <span className="ml-2 text-xs text-slate-500">Uploading…</span>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
