import { z } from "zod";
import type { CanonicalField } from "./columnMap";

export type CandidateRowInput = Partial<Record<CanonicalField, string>>;

const numberOrNull = (v: string | undefined) => {
  if (!v) return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

export const NormalizedCandidateSchema = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  fullName: z.string().nullable(),
  email: z.string().email().nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  linkedinUrl: z.string().url().nullable(),
  currentTitle: z.string().nullable(),
  yearsExperience: z.number().nullable(),
  desiredSalary: z.number().nullable(),
  notes: z.string().nullable(),
  resumeFilePath: z.string().nullable(),
  resumeUrl: z.string().url().nullable(),
});

export type NormalizedCandidate = z.infer<typeof NormalizedCandidateSchema>;

export function normalizeRow(row: CandidateRowInput): {
  candidate: NormalizedCandidate | null;
  errors: string[];
} {
  const errors: string[] = [];

  const trim = (s: string | undefined) =>
    s && s.trim().length > 0 ? s.trim() : null;

  const firstName = trim(row.first_name);
  const lastName = trim(row.last_name);
  const fullNameRaw = trim(row.full_name);
  const fullName =
    fullNameRaw ?? ([firstName, lastName].filter(Boolean).join(" ") || null);

  const emailRaw = trim(row.email);
  let email: string | null = null;
  if (emailRaw) {
    const parsed = z.string().email().safeParse(emailRaw.toLowerCase());
    if (parsed.success) email = parsed.data;
    else errors.push(`invalid email: ${emailRaw}`);
  }

  const linkedinRaw = trim(row.linkedin_url);
  let linkedinUrl: string | null = null;
  if (linkedinRaw) {
    const withProto = /^https?:\/\//.test(linkedinRaw)
      ? linkedinRaw
      : `https://${linkedinRaw}`;
    const parsed = z.string().url().safeParse(withProto);
    if (parsed.success) linkedinUrl = parsed.data;
  }

  const resumeUrlRaw = trim(row.resume_url);
  let resumeUrl: string | null = null;
  if (resumeUrlRaw) {
    const parsed = z.string().url().safeParse(resumeUrlRaw);
    if (parsed.success) resumeUrl = parsed.data;
    else errors.push(`invalid resume_url: ${resumeUrlRaw}`);
  }

  if (!fullName && !email) {
    return {
      candidate: null,
      errors: [...errors, "row has neither name nor email"],
    };
  }

  return {
    candidate: {
      firstName,
      lastName,
      fullName,
      email,
      phone: trim(row.phone),
      location: trim(row.location),
      linkedinUrl,
      currentTitle: trim(row.current_title),
      yearsExperience: numberOrNull(row.years_experience),
      desiredSalary: numberOrNull(row.desired_salary),
      notes: trim(row.notes),
      resumeFilePath: trim(row.resume_file_path),
      resumeUrl,
    },
    errors,
  };
}
