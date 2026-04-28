"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  ResumeProfile,
  ResumeExperienceItem,
} from "@/lib/db/schema";

export type CandidateEditable = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedinUrl: string | null;
  currentTitle: string | null;
  yearsExperience: string | null;
  summary: string | null;
  notes: string | null;
  profile: ResumeProfile | null;
};

type ListField = "skills" | "certifications" | "education";

const LIST_FIELDS: Array<{ key: ListField; label: string; placeholder: string }> = [
  { key: "skills", label: "Skills", placeholder: "e.g. SQL" },
  {
    key: "certifications",
    label: "Certifications & licenses",
    placeholder: "e.g. PMP",
  },
  { key: "education", label: "Education", placeholder: "e.g. BS, MIT, 2014" },
];

export function CandidateFieldsEditor({
  candidate,
}: {
  candidate: CandidateEditable;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [scalar, setScalar] = useState({
    fullName: candidate.fullName ?? "",
    email: candidate.email ?? "",
    phone: candidate.phone ?? "",
    location: candidate.location ?? "",
    linkedinUrl: candidate.linkedinUrl ?? "",
    currentTitle: candidate.currentTitle ?? "",
    yearsExperience: candidate.yearsExperience ?? "",
    summary: candidate.summary ?? "",
    notes: candidate.notes ?? "",
  });

  // Each list section is edited as an array of strings.
  const initialLists: Record<ListField, string[]> = {
    skills: stringToList(candidate.profile?.skills),
    certifications: stringToList(candidate.profile?.certifications),
    education: stringToList(candidate.profile?.education),
  };
  const [lists, setLists] = useState(initialLists);

  const [experience, setExperience] = useState<ResumeExperienceItem[]>(
    candidate.profile?.experienceItems ?? [],
  );

  function setScalarField<K extends keyof typeof scalar>(key: K, value: string) {
    setScalar((cur) => ({ ...cur, [key]: value }));
    setSaved(false);
  }

  function setListEntry(key: ListField, idx: number, value: string) {
    setLists((cur) => {
      const next = [...cur[key]];
      next[idx] = value;
      return { ...cur, [key]: next };
    });
    setSaved(false);
  }
  function addListEntry(key: ListField) {
    setLists((cur) => ({ ...cur, [key]: [...cur[key], ""] }));
    setSaved(false);
  }
  function removeListEntry(key: ListField, idx: number) {
    setLists((cur) => ({ ...cur, [key]: cur[key].filter((_, i) => i !== idx) }));
    setSaved(false);
  }

  function setExperienceField(
    idx: number,
    key: keyof ResumeExperienceItem,
    value: string,
  ) {
    setExperience((cur) => {
      const next = [...cur];
      next[idx] = { ...next[idx], [key]: value };
      return next;
    });
    setSaved(false);
  }
  function addExperience() {
    setExperience((cur) => [
      ...cur,
      { dates: "", title: "", company: "", location: "", description: "" },
    ]);
    setSaved(false);
  }
  function removeExperience(idx: number) {
    setExperience((cur) => cur.filter((_, i) => i !== idx));
    setSaved(false);
  }

  async function onSave() {
    setBusy(true);
    setError(null);
    setSaved(false);

    const cleanedLists: Record<ListField, string[]> = {
      skills: lists.skills.map((s) => s.trim()).filter(Boolean),
      certifications: lists.certifications
        .map((s) => s.trim())
        .filter(Boolean),
      education: lists.education.map((s) => s.trim()).filter(Boolean),
    };

    const cleanedExperience = experience
      .map((it) => ({
        dates: it.dates?.trim() || undefined,
        title: it.title?.trim() || undefined,
        company: it.company?.trim() || undefined,
        location: it.location?.trim() || undefined,
        description: it.description?.trim() || undefined,
      }))
      .filter(
        (it) =>
          it.dates || it.title || it.company || it.location || it.description,
      );

    const profile: ResumeProfile = {
      ...(candidate.profile ?? {}),
      skills: cleanedLists.skills.join("\n") || undefined,
      certifications: cleanedLists.certifications.join("\n") || undefined,
      education: cleanedLists.education.join("\n") || undefined,
      experienceItems: cleanedExperience.length ? cleanedExperience : undefined,
    };

    const yearsParsed = scalar.yearsExperience.trim()
      ? Number(scalar.yearsExperience)
      : null;

    const body = {
      fullName: scalar.fullName.trim() || null,
      email: scalar.email.trim() || null,
      phone: scalar.phone.trim() || null,
      location: scalar.location.trim() || null,
      linkedinUrl: scalar.linkedinUrl.trim() || null,
      currentTitle: scalar.currentTitle.trim() || null,
      yearsExperience: yearsParsed != null && Number.isFinite(yearsParsed)
        ? yearsParsed
        : null,
      summary: scalar.summary.trim() || null,
      notes: scalar.notes.trim() || null,
      profile,
      profileEditedKeys: [
        "skills",
        "certifications",
        "education",
        "experienceItems",
      ],
    };

    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Full name">
          <input
            value={scalar.fullName}
            onChange={(e) => setScalarField("fullName", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={scalar.email}
            onChange={(e) => setScalarField("email", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="Phone">
          <input
            value={scalar.phone}
            onChange={(e) => setScalarField("phone", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="Location">
          <input
            value={scalar.location}
            onChange={(e) => setScalarField("location", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="LinkedIn URL">
          <input
            value={scalar.linkedinUrl}
            onChange={(e) => setScalarField("linkedinUrl", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="Current title">
          <input
            value={scalar.currentTitle}
            onChange={(e) => setScalarField("currentTitle", e.target.value)}
            className="input"
          />
        </Field>
        <Field label="Years of experience">
          <input
            type="number"
            step="0.1"
            min="0"
            value={scalar.yearsExperience}
            onChange={(e) => setScalarField("yearsExperience", e.target.value)}
            className="input"
          />
        </Field>
      </div>

      <Field label="Summary / about">
        <textarea
          value={scalar.summary}
          onChange={(e) => setScalarField("summary", e.target.value)}
          rows={3}
          className="input"
        />
      </Field>

      <Field label="Notes">
        <textarea
          value={scalar.notes}
          onChange={(e) => setScalarField("notes", e.target.value)}
          rows={3}
          className="input"
        />
      </Field>

      {LIST_FIELDS.map((cfg) => (
        <ListEditor
          key={cfg.key}
          label={cfg.label}
          placeholder={cfg.placeholder}
          values={lists[cfg.key]}
          onChange={(idx, v) => setListEntry(cfg.key, idx, v)}
          onAdd={() => addListEntry(cfg.key)}
          onRemove={(idx) => removeListEntry(cfg.key, idx)}
        />
      ))}

      <ExperienceEditor
        items={experience}
        onChange={setExperienceField}
        onAdd={addExperience}
        onRemove={removeExperience}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save candidate fields"}
        </button>
        {saved && <span className="text-xs text-emerald-700">Saved.</span>}
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>

      <style>{`
        .input {
          margin-top: 4px;
          width: 100%;
          border: 1px solid rgb(203 213 225);
          border-radius: 4px;
          padding: 6px 8px;
          font-size: 13px;
        }
      `}</style>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

function ListEditor({
  label,
  placeholder,
  values,
  onChange,
  onAdd,
  onRemove,
}: {
  label: string;
  placeholder: string;
  values: string[];
  onChange: (idx: number, v: string) => void;
  onAdd: () => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <button
          type="button"
          onClick={onAdd}
          className="text-xs text-blue-700 hover:underline"
        >
          + Add
        </button>
      </div>
      {values.length === 0 ? (
        <p className="text-xs italic text-slate-400">No entries yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {values.map((v, idx) => (
            <li key={idx} className="flex items-center gap-2">
              <input
                value={v}
                placeholder={placeholder}
                onChange={(e) => onChange(idx, e.target.value)}
                className="input"
              />
              <button
                type="button"
                onClick={() => onRemove(idx)}
                className="text-xs text-rose-600 hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ExperienceEditor({
  items,
  onChange,
  onAdd,
  onRemove,
}: {
  items: ResumeExperienceItem[];
  onChange: (
    idx: number,
    key: keyof ResumeExperienceItem,
    v: string,
  ) => void;
  onAdd: () => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600">Experience</span>
        <button
          type="button"
          onClick={onAdd}
          className="text-xs text-blue-700 hover:underline"
        >
          + Add role
        </button>
      </div>
      {items.length === 0 && (
        <p className="text-xs italic text-slate-400">No experience items yet.</p>
      )}
      <div className="space-y-3">
        {items.map((it, idx) => (
          <div
            key={idx}
            className="rounded-md border border-slate-200 bg-white p-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field label="Title">
                <input
                  value={it.title ?? ""}
                  onChange={(e) => onChange(idx, "title", e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="Company">
                <input
                  value={it.company ?? ""}
                  onChange={(e) => onChange(idx, "company", e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="Dates">
                <input
                  value={it.dates ?? ""}
                  placeholder="Jan 2020 - Present"
                  onChange={(e) => onChange(idx, "dates", e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="Location">
                <input
                  value={it.location ?? ""}
                  onChange={(e) => onChange(idx, "location", e.target.value)}
                  className="input"
                />
              </Field>
            </div>
            <Field label="Description">
              <textarea
                value={it.description ?? ""}
                onChange={(e) => onChange(idx, "description", e.target.value)}
                rows={2}
                className="input"
              />
            </Field>
            <div className="mt-2 text-right">
              <button
                type="button"
                onClick={() => onRemove(idx)}
                className="text-xs text-rose-600 hover:underline"
              >
                Remove role
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function stringToList(value?: string): string[] {
  if (!value) return [];
  const split = value
    .split(/\n+|,\s*|\s*•\s*|\s*·\s*/)
    .map((t) => t.trim())
    .filter(Boolean);
  return split;
}
