// Canonical-candidate refresh from a newly-parsed document.
//
// Called after a resume or LinkedIn TXT upload. Takes the freshly parsed
// extraction and merges useful new information into the canonical
// candidate record without:
//   - overwriting fields the recruiter has manually edited
//     (`candidates.manualEdits[field]` is truthy);
//   - overwriting strong existing data with thinner / weaker data;
//   - blindly merging tailored resume copy into the canonical summary.
//
// The merge is deliberately conservative. When in doubt we leave the
// canonical record alone and let the document keep its tailored copy.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidates } from "@/lib/db/schema";
import type {
  ResumeExperienceItem,
  ResumeProfile,
} from "@/lib/db/schema";
import type { ResumeExtractResult } from "@/lib/parsing/resume";
import { extractCandidateFields } from "@/lib/parsing/candidate-fields";
import { totalWorkMonths } from "@/lib/parsing/experience-stats";

type Existing = typeof candidates.$inferSelect;

type ScalarKey =
  | "fullName"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "location"
  | "linkedinUrl"
  | "currentTitle"
  | "yearsExperience"
  | "summary";

const SCALAR_FIELDS_FROM_EXTRACTION: Array<{
  key: ScalarKey;
  source: keyof ReturnType<typeof extractCandidateFields>;
}> = [
  { key: "fullName", source: "full_name" },
  { key: "email", source: "email" },
  { key: "phone", source: "phone" },
  { key: "location", source: "location" },
  { key: "linkedinUrl", source: "linkedin_url" },
  { key: "currentTitle", source: "current_title" },
];

export type RefreshResult = {
  changedFields: string[];
  skippedManualFields: string[];
  appliedYears: number | null;
};

export async function refreshCandidateFromExtraction(args: {
  candidateId: string;
  extraction: ResumeExtractResult;
}): Promise<RefreshResult> {
  const fields = extractCandidateFields(args.extraction);

  const [existing] = await db
    .select()
    .from(candidates)
    .where(eq(candidates.id, args.candidateId))
    .limit(1);
  if (!existing) {
    return { changedFields: [], skippedManualFields: [], appliedYears: null };
  }

  const manualEdits: Record<string, boolean> =
    (existing.manualEdits as Record<string, boolean> | null) ?? {};
  const updates: Partial<typeof candidates.$inferInsert> = {};
  const changed: string[] = [];
  const skippedManual: string[] = [];

  // ---- scalar fields ----
  for (const { key, source } of SCALAR_FIELDS_FROM_EXTRACTION) {
    const incomingRaw = fields[source];
    if (typeof incomingRaw !== "string" || !incomingRaw.trim()) continue;
    if (manualEdits[key]) {
      skippedManual.push(key);
      continue;
    }
    const incoming = incomingRaw.trim();
    const current = (existing as Record<string, unknown>)[key];
    const decision = decideScalar({
      key,
      current: typeof current === "string" ? current : null,
      incoming,
      sourceKind: args.extraction.sourceKind,
    });
    if (decision.use) {
      (updates as Record<string, unknown>)[key] = incoming;
      changed.push(key);
    }
  }

  // first / last name follow full name when we update it.
  if (
    "fullName" in updates &&
    typeof updates.fullName === "string" &&
    !manualEdits.firstName &&
    !manualEdits.lastName
  ) {
    const parts = updates.fullName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      updates.firstName = parts[0];
      updates.lastName = parts.slice(1).join(" ");
      changed.push("firstName", "lastName");
    }
  }

  // ---- yearsExperience ----
  let appliedYears: number | null = null;
  const profile = args.extraction.profile;
  if (profile?.experienceItems?.length) {
    const months = totalWorkMonths(profile.experienceItems);
    if (months != null) {
      appliedYears = Math.round((months / 12) * 10) / 10;
      const currentYears = parseFloat(existing.yearsExperience ?? "");
      if (!manualEdits.yearsExperience) {
        if (Number.isNaN(currentYears) || appliedYears > currentYears) {
          updates.yearsExperience = appliedYears.toFixed(2);
          changed.push("yearsExperience");
        }
      } else {
        skippedManual.push("yearsExperience");
      }
    }
  }

  // ---- summary / about ----
  // Only refresh from LinkedIn About — resume objectives are usually
  // tailored to a single role and don't belong in the canonical summary.
  if (
    profile?.about &&
    profile.about.length > 40 &&
    !manualEdits.summary &&
    args.extraction.sourceKind === "linkedin_text"
  ) {
    const incoming = profile.about.trim();
    const current = existing.summary?.trim() ?? "";
    if (incoming.length > current.length * 1.2 || !current) {
      updates.summary = incoming;
      changed.push("summary");
    }
  } else if (manualEdits.summary && profile?.about) {
    skippedManual.push("summary");
  }

  // ---- structured profile (skills / certs / education / experience) ----
  const mergedProfile = mergeProfile({
    current: (existing.profile as ResumeProfile | null) ?? null,
    incoming: profile,
    manualEdits,
    skippedManual,
    changed,
  });
  if (mergedProfile) {
    updates.profile = mergedProfile;
    if (!changed.includes("profile")) changed.push("profile");
  }

  if (Object.keys(updates).length) {
    await db
      .update(candidates)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(candidates.id, args.candidateId));
  }

  return {
    changedFields: changed,
    skippedManualFields: skippedManual,
    appliedYears,
  };
}

// Decide whether to keep `current` or take `incoming` for a scalar text
// field. Rules: empty current → take incoming; non-empty current is kept
// unless the incoming evidence is materially better (longer for free-text,
// or different for short identifiers).
function decideScalar(args: {
  key: ScalarKey;
  current: string | null;
  incoming: string;
  sourceKind: string;
}): { use: boolean } {
  const { current, incoming } = args;
  if (!current) return { use: true };
  if (current.trim().toLowerCase() === incoming.trim().toLowerCase()) {
    return { use: false };
  }
  // For email / phone / linkedin we don't replace a valid existing value
  // — that gets handled by candidate_identifiers dedup elsewhere. Here we
  // only fill blanks.
  if (
    args.key === "email" ||
    args.key === "phone" ||
    args.key === "linkedinUrl"
  ) {
    return { use: false };
  }
  // For full name, keep current — names rarely change and overwriting on
  // a weaker capture is expensive to undo.
  if (args.key === "fullName") {
    return { use: false };
  }
  // Title / location / summary: prefer incoming if it's meaningfully longer
  // (which usually means more specific) AND not a substring of current.
  if (
    incoming.length > current.length * 1.2 &&
    !current.toLowerCase().includes(incoming.toLowerCase())
  ) {
    return { use: true };
  }
  return { use: false };
}

// Conservative profile-section merge.
function mergeProfile(args: {
  current: ResumeProfile | null;
  incoming: ResumeProfile | null | undefined;
  manualEdits: Record<string, boolean>;
  skippedManual: string[];
  changed: string[];
}): ResumeProfile | null {
  const { current, incoming, manualEdits, skippedManual, changed } = args;
  if (!incoming) return null;
  const out: ResumeProfile = { ...(current ?? {}) };
  let mutated = false;

  // Scalar profile sub-fields we let parser refresh (still respecting
  // manual-edit flags). Tailored "headline"/"about" stay on the document
  // record — they're only promoted via the candidate.summary path above.
  const scalarSubfields: Array<keyof ResumeProfile> = [
    "headline",
    "location",
  ];
  for (const k of scalarSubfields) {
    const v = incoming[k];
    if (typeof v !== "string" || !v.trim()) continue;
    const flagKey = `profile.${k}`;
    if (manualEdits[flagKey]) {
      skippedManual.push(flagKey);
      continue;
    }
    const cur = typeof out[k] === "string" ? (out[k] as string) : "";
    if (!cur || v.length > cur.length * 1.2) {
      (out as Record<string, unknown>)[k] = v.trim();
      mutated = true;
      changed.push(flagKey);
    }
  }

  // skills / certifications / languages / interests: union + dedup at the
  // line level (LinkedIn renders these as newline-separated lists). We
  // bail on the whole set if a manual edit flag is on.
  const listSections: Array<keyof ResumeProfile> = [
    "skills",
    "certifications",
    "languages",
    "interests",
    "courses",
    "honors",
    "publications",
    "projects",
  ];
  for (const k of listSections) {
    const flagKey = `profile.${k}`;
    if (manualEdits[flagKey]) {
      if (incoming[k]) skippedManual.push(flagKey);
      continue;
    }
    const merged = mergeListSection(
      typeof out[k] === "string" ? (out[k] as string) : "",
      typeof incoming[k] === "string" ? (incoming[k] as string) : "",
    );
    if (merged != null) {
      (out as Record<string, unknown>)[k] = merged;
      mutated = true;
      changed.push(flagKey);
    }
  }

  // education: free-text section. Treat as line-based dedup like list
  // sections — line ordering preserved from existing record first.
  const eduFlag = "profile.education";
  if (!manualEdits[eduFlag]) {
    const merged = mergeListSection(
      typeof out.education === "string" ? out.education : "",
      typeof incoming.education === "string" ? incoming.education : "",
    );
    if (merged != null) {
      out.education = merged;
      mutated = true;
      changed.push(eduFlag);
    }
  } else if (incoming.education) {
    skippedManual.push(eduFlag);
  }

  // experience items: dedup by title + company + date range. Existing
  // entries are preserved in place; new entries get appended.
  const expFlag = "profile.experienceItems";
  if (!manualEdits[expFlag]) {
    const dedup = dedupExperience(
      out.experienceItems ?? [],
      incoming.experienceItems ?? [],
    );
    if (dedup.changed) {
      out.experienceItems = dedup.items;
      mutated = true;
      changed.push(expFlag);
    }
  } else if (incoming.experienceItems?.length) {
    skippedManual.push(expFlag);
  }

  return mutated ? out : null;
}

// Union two newline/comma separated list-section strings, normalising
// each entry for dedup but preserving the original casing of the first
// occurrence. Returns `null` when nothing changes.
function mergeListSection(
  current: string,
  incoming: string,
): string | null {
  if (!incoming || !incoming.trim()) return null;
  const split = (s: string): string[] =>
    s
      .split(/\n+|,\s*|\s*•\s*|\s*·\s*/)
      .map((t) => t.trim())
      .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...split(current), ...split(incoming)]) {
    const key = item.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  const next = out.join("\n");
  if (next === current) return null;
  return next;
}

function dedupExperience(
  current: ResumeExperienceItem[],
  incoming: ResumeExperienceItem[],
): { items: ResumeExperienceItem[]; changed: boolean } {
  if (!incoming.length) return { items: current, changed: false };
  const keyOf = (e: ResumeExperienceItem) =>
    [
      (e.title ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
      (e.company ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
      (e.dates ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
    ].join("|");
  const seen = new Set(current.map(keyOf));
  const merged: ResumeExperienceItem[] = [...current];
  let changed = false;
  for (const item of incoming) {
    const k = keyOf(item);
    if (!k.replace(/\|/g, "").length) continue;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
    changed = true;
  }
  return { items: merged, changed };
}
