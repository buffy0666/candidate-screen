// Best-effort field inference from a resume/profile extraction.
//
// Used by the batch importer to populate canonical candidate fields from
// PDFs/HTML/TXT without asking the user to map columns. Confidence is
// conservative: anything we're unsure about is left blank rather than
// guessed.

import type { ResumeExtractResult } from "./resume";
import type { LinkedInProfile } from "./linkedin-text";
import { totalWorkMonths } from "./experience-stats";

export type ExtractedCandidateFields = {
  full_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  linkedin_url?: string;
  location?: string;
  current_title?: string;
  years_experience?: string;
  notes?: string;
};

const EMAIL_RE =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

const LINKEDIN_RE =
  /https?:\/\/(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_/%.]+/i;

// Phone: relatively permissive — must include 10+ digits in a contiguous run
// (allowing spaces, dashes, parens, dots, leading +). Used only after we've
// stripped obvious URL/year noise.
const PHONE_RE =
  /(?:\+?\d[\s.\-()]*){10,}\d/;

export function extractCandidateFields(
  result: ResumeExtractResult,
): ExtractedCandidateFields {
  const out: ExtractedCandidateFields = {};

  // Prefer the structured LinkedIn profile when we have one — those fields
  // were already validated by the section parser.
  if (result.profile) {
    fillFromLinkedInProfile(out, result.profile);
    const totalMonths = totalWorkMonths(result.profile.experienceItems);
    if (totalMonths != null && !out.years_experience) {
      out.years_experience = (Math.round((totalMonths / 12) * 10) / 10).toString();
    }
  }

  // Always run heuristic over the cleaned text — this fills gaps for plain
  // PDF/HTML/TXT and adds email/phone/linkedin even when the profile path
  // didn't surface them.
  fillFromText(out, result.text);

  // Split full_name → first/last (only when we don't already have them).
  if (out.full_name && (!out.first_name || !out.last_name)) {
    const parts = out.full_name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      out.first_name = out.first_name ?? parts[0];
      out.last_name = out.last_name ?? parts.slice(1).join(" ");
    }
  }

  return out;
}

function fillFromLinkedInProfile(
  out: ExtractedCandidateFields,
  profile: LinkedInProfile,
) {
  if (profile.name && !out.full_name) out.full_name = profile.name.trim();
  if (profile.location && !out.location) out.location = profile.location.trim();

  // Headline is often "Title at Company" or just a title. Prefer the most
  // recent experience item's title when available, otherwise fall back to
  // the headline (cleaned up).
  const firstExp = profile.experienceItems?.[0];
  if (firstExp?.title && !out.current_title) {
    out.current_title = firstExp.title.trim();
  } else if (profile.headline && !out.current_title) {
    out.current_title = cleanHeadlineForTitle(profile.headline);
  }
}

function cleanHeadlineForTitle(headline: string): string {
  // "Senior Engineer at Acme · 5y" → "Senior Engineer"
  // "Product Manager | Fintech | Open to work" → "Product Manager"
  const trimmed = headline.split(/\s+(?:at|@)\s+/i)[0];
  return trimmed.split(/\s*[|·•]\s*/)[0].trim();
}

function fillFromText(out: ExtractedCandidateFields, text: string) {
  if (!text) return;

  // First non-empty line is often the candidate's name on PDF resumes.
  if (!out.full_name) {
    const guess = guessNameFromTopOfDocument(text);
    if (guess) out.full_name = guess;
  }

  if (!out.email) {
    const m = text.match(EMAIL_RE);
    if (m) out.email = m[0].toLowerCase();
  }

  if (!out.linkedin_url) {
    const m = text.match(LINKEDIN_RE);
    if (m) out.linkedin_url = m[0];
  }

  if (!out.phone) {
    const phone = guessPhone(text);
    if (phone) out.phone = phone;
  }

  if (!out.location) {
    const loc = guessLocationFromTopOfDocument(text);
    if (loc) out.location = loc;
  }

  if (!out.current_title) {
    const title = guessCurrentTitle(text);
    if (title) out.current_title = title;
  }
}

function guessNameFromTopOfDocument(text: string): string | undefined {
  const lines = text.split(/\r?\n/, 30);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.length > 80) continue;
    if (/[@\d]/.test(line)) continue;
    if (/^(curriculum vitae|resume|cv)$/i.test(line)) continue;
    const words = line.split(/\s+/);
    if (words.length < 2 || words.length > 5) continue;
    const capWords = words.filter((w) => /^[A-Z][\p{L}'’.\-]+/u.test(w));
    if (capWords.length >= Math.max(2, words.length - 1)) {
      return line;
    }
  }
  return undefined;
}

function guessLocationFromTopOfDocument(text: string): string | undefined {
  // Look at the top ~20 lines for a "City, ST" or "City, Country" line.
  const lines = text.split(/\r?\n/, 25);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.length > 80) continue;
    if (EMAIL_RE.test(line)) continue;
    if (LINKEDIN_RE.test(line)) continue;
    const commaParts = line.split(",").map((s) => s.trim()).filter(Boolean);
    if (commaParts.length < 2 || commaParts.length > 3) continue;
    // Each chunk should look word-y, not phone-number-y.
    if (commaParts.some((p) => /\d{3,}/.test(p))) continue;
    if (commaParts.every((p) => /^[\p{L}\s.\-]{2,}$/u.test(p))) {
      return line;
    }
  }
  return undefined;
}

function guessCurrentTitle(text: string): string | undefined {
  // Look for an "Experience" / "Work Experience" header followed within a few
  // lines by what looks like a title line. Title heuristic: short line, mostly
  // letters, not a date, ideally containing a known role token.
  const lines = text.split(/\r?\n/);
  const ROLE_TOKENS =
    /\b(engineer|developer|designer|manager|director|analyst|consultant|specialist|architect|scientist|lead|founder|owner|recruiter|coordinator|administrator|associate|officer|president|principal|partner|attorney|paralegal|accountant|nurse|physician|teacher|professor|technician|operator|advisor|strategist|writer|editor|producer)\b/i;
  for (let i = 0; i < lines.length; i++) {
    if (!/^(work experience|professional experience|experience|employment history)$/i.test(lines[i].trim())) {
      continue;
    }
    for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
      const ln = lines[j].trim();
      if (!ln) continue;
      if (ln.length > 90) continue;
      if (/^\d{4}\b/.test(ln)) continue;
      if (ROLE_TOKENS.test(ln)) {
        return ln.split(/\s*[|•·]\s*/)[0].trim();
      }
    }
    break;
  }
  return undefined;
}

function guessPhone(text: string): string | undefined {
  const head = text.slice(0, 4000);
  // Strip URLs first so digits in URLs don't trip the matcher.
  const stripped = head.replace(/https?:\/\/\S+/g, " ");
  const m = stripped.match(PHONE_RE);
  if (!m) return undefined;
  const raw = m[0].trim();
  // Reject obvious non-phones (year ranges, account numbers).
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return undefined;
  return raw;
}
