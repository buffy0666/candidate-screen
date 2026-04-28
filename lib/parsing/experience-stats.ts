// Experience-derived metrics used in the candidate UI.
//
// Two figures:
//   - Years of Work Experience: union of months across all parsed date
//     ranges. Overlapping intervals (e.g. concurrent roles) are merged so we
//     don't double-count.
//   - Years of Relevant Experience: same union, but restricted to entries
//     whose title shares a meaningful token with an "anchor" (current title
//     or a target-role string supplied by the caller).
//
// Both are conservative — when dates can't be parsed we return null and the
// UI surfaces a dash instead of fabricating a number.

import type { ResumeExperienceItem } from "@/lib/db/schema";

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const DATE_RANGE_RE =
  /^\s*(?:([A-Za-z]{3,9})\.?\s+)?(\d{4})\s*[–—-]\s*(?:(?:([A-Za-z]{3,9})\.?\s+)?(\d{4})|present|current)\b/i;

type DateRange = { startY: number; startM: number; endY: number; endM: number };

export function parseDateRange(s: string, now: Date = new Date()): DateRange | null {
  if (!s) return null;
  const m = s.match(DATE_RANGE_RE);
  if (!m) return null;
  const startMonth = m[1] ? (MONTH_INDEX[m[1].toLowerCase()] ?? 0) : 0;
  const startYear = parseInt(m[2], 10);
  let endMonth: number;
  let endYear: number;
  // Detect "Present" / "Current" by checking whether m[4] (end year) is undefined.
  if (!m[4]) {
    endMonth = now.getMonth();
    endYear = now.getFullYear();
  } else {
    endMonth = m[3] ? (MONTH_INDEX[m[3].toLowerCase()] ?? 11) : 11;
    endYear = parseInt(m[4], 10);
  }
  // Sanity: end must be on or after start.
  if (endYear < startYear || (endYear === startYear && endMonth < startMonth)) {
    return null;
  }
  return { startY: startYear, startM: startMonth, endY: endYear, endM: endMonth };
}

// Inclusive union: each month covered by any range counts once.
export function totalMonthsUnion(ranges: DateRange[]): number {
  const months = new Set<string>();
  for (const r of ranges) {
    let y = r.startY;
    let m = r.startM;
    while (y < r.endY || (y === r.endY && m <= r.endM)) {
      months.add(`${y}-${m}`);
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
    }
  }
  return months.size;
}

export function totalWorkMonths(
  items: ResumeExperienceItem[] | undefined | null,
  now: Date = new Date(),
): number | null {
  if (!items?.length) return null;
  const ranges = items
    .map((it) => parseDateRange(it.dates ?? "", now))
    .filter((r): r is DateRange => r !== null);
  if (!ranges.length) return null;
  return totalMonthsUnion(ranges);
}

const STOPWORDS = new Set<string>([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "into",
  "over",
  "under",
  "of",
  "on",
  "at",
  "by",
  "an",
  "in",
  "to",
  "is",
  "be",
  "or",
  "as",
  "our",
  "you",
  "we",
  "co",
  "inc",
  "llc",
  "ltd",
  "corp",
  // Generic seniority words — alone they aren't enough to call something
  // "relevant", so we drop them from the matching set.
  "senior",
  "junior",
  "lead",
  "principal",
  "staff",
  "associate",
  "assistant",
  "head",
  "chief",
  "director",
  "vice",
  "president",
  "manager", // "manager" is too generic on its own; require a domain noun beside it.
]);

export function tokensFromTitle(title: string | null | undefined): Set<string> {
  if (!title) return new Set();
  const out = new Set<string>();
  for (const tok of title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)) {
    if (tok.length < 3) continue;
    if (STOPWORDS.has(tok)) continue;
    out.add(tok);
  }
  return out;
}

export function relevantWorkMonths(
  items: ResumeExperienceItem[] | undefined | null,
  anchor: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!items?.length) return null;
  const anchorTokens = tokensFromTitle(anchor);
  if (!anchorTokens.size) return null;
  const ranges: DateRange[] = [];
  for (const it of items) {
    const r = parseDateRange(it.dates ?? "", now);
    if (!r) continue;
    const itemTokens = tokensFromTitle(it.title ?? "");
    let overlap = false;
    for (const tok of itemTokens) {
      if (anchorTokens.has(tok)) {
        overlap = true;
        break;
      }
    }
    if (overlap) ranges.push(r);
  }
  if (!ranges.length) return null;
  return totalMonthsUnion(ranges);
}

// JD-anchored relevance — combines the JD title with its required-skill /
// qualification / domain tokens so the relevance check is grounded in the
// JOB's needs rather than the candidate's current title.
export function buildJdAnchor(jd: {
  title: string;
  parsed: {
    requiredSkills?: string[];
    domains?: string[];
    qualifications?: string[];
  };
}): { tokens: Set<string>; label: string } {
  const tokens = new Set<string>();
  const addAll = (s: string | undefined) => {
    if (!s) return;
    for (const t of tokensFromTitle(s)) tokens.add(t);
  };
  addAll(jd.title);
  for (const s of jd.parsed.requiredSkills ?? []) addAll(s);
  for (const s of jd.parsed.domains ?? []) addAll(s);
  for (const s of jd.parsed.qualifications ?? []) addAll(s);
  // Label that gets surfaced to the model + UI: the JD title plus the
  // strongest distinguishing tokens we used.
  return { tokens, label: jd.title };
}

export function relevantWorkMonthsAgainstJd(
  items: ResumeExperienceItem[] | undefined | null,
  anchorTokens: Set<string>,
  now: Date = new Date(),
): number | null {
  if (!items?.length) return null;
  if (!anchorTokens.size) return null;
  const ranges: DateRange[] = [];
  for (const it of items) {
    const r = parseDateRange(it.dates ?? "", now);
    if (!r) continue;
    // Look for token overlap in title AND description — a candidate whose
    // title is generic ("Manager") but whose description is full of the JD's
    // required terms still counts as relevant. This matters precisely
    // because the user asked us to anchor on JD requirements, not titles.
    const haystack = `${it.title ?? ""}\n${it.description ?? ""}`;
    const hayTokens = tokensFromTitle(haystack);
    let overlap = false;
    for (const tok of hayTokens) {
      if (anchorTokens.has(tok)) {
        overlap = true;
        break;
      }
    }
    if (overlap) ranges.push(r);
  }
  if (!ranges.length) return null;
  return totalMonthsUnion(ranges);
}

// "8.5 yrs" / "11 mo" / "1 yr 3 mo" — tuned for compact dashboard cards.
export function formatYears(months: number | null): string {
  if (months == null) return "—";
  if (months <= 0) return "0";
  const years = months / 12;
  if (months < 12) return `${months} mo`;
  if (months % 12 === 0) {
    const y = months / 12;
    return `${y} ${y === 1 ? "yr" : "yrs"}`;
  }
  return `${years.toFixed(1)} yrs`;
}
