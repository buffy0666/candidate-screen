import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  candidateIdentifiers,
  accountCandidates,
  importBatches,
  importBatchCandidates,
  candidateMergeSuggestions,
} from "@/lib/db/schema";
import type { ImportRowError } from "@/lib/db/schema";
import { normalizeRow, type NormalizedCandidate } from "./normalize";
import type { CanonicalField } from "./columnMap";

export type ImportStatusValue = "complete" | "needs_qc" | "needs_update";

export type CommitResult = {
  importBatchId: string;
  insertedCandidateIds: string[];
  insertedAccountCandidateIds: string[];
  weakMatchCount: number;
  errors: ImportRowError[];
  insertedCandidates: Array<{
    id: string;
    accountCandidateId: string;
    fullName: string;
    currentTitle: string | null;
    email: string | null;
    location: string | null;
    matchStrength: "strong" | "created" | "weak_review";
    importStatus: ImportStatusValue;
  }>;
};

/**
 * Imports a batch of candidate rows into a specific account.
 *
 * Matching: each row is fingerprinted by its identifiers (email, linkedin,
 * phone). A strong match reuses an existing canonical candidate. A weak
 * match (name + city overlap, but no shared identifier) reuses the row
 * AND files a `candidate_merge_suggestions` record for admin review.
 * No identifier match → a new canonical candidate is created.
 *
 * Account context: every imported row gets an `account_candidates` row
 * for `accountId`. If the importing user is provided, they are set as the
 * `primary_recruiter_id` on newly-created links. Existing links keep their
 * current owner.
 */
export async function commitImport(args: {
  orgId: string;
  accountId: string;
  uploadedBy?: string;
  filename: string;
  columnMap: Record<string, CanonicalField>;
  rows: Record<string, string>[];
  // Default Import Status applied to new account_candidates rows. Existing
  // links are left alone — a recruiter who has already curated a candidate
  // shouldn't have their state overwritten by a re-import.
  importStatus?: ImportStatusValue;
}): Promise<CommitResult> {
  const importStatus: ImportStatusValue =
    args.importStatus ?? "needs_update";
  const [batch] = await db
    .insert(importBatches)
    .values({
      orgId: args.orgId,
      accountId: args.accountId,
      uploadedBy: args.uploadedBy,
      filename: args.filename,
      rowCount: args.rows.length,
      status: "running",
      columnMap: args.columnMap,
    })
    .returning({ id: importBatches.id });

  const errors: ImportRowError[] = [];
  const insertedCandidateIds: string[] = [];
  const insertedAccountCandidateIds: string[] = [];
  const insertedCandidates: CommitResult["insertedCandidates"] = [];
  let weakMatchCount = 0;

  for (let i = 0; i < args.rows.length; i++) {
    const source = args.rows[i];
    const mapped: Record<string, string> = {};
    for (const [sourceCol, canonical] of Object.entries(args.columnMap)) {
      const v = source[sourceCol];
      if (v && String(v).trim()) mapped[canonical] = String(v).trim();
    }
    const { candidate, errors: rowErrors } = normalizeRow(mapped);
    if (rowErrors.length) {
      rowErrors.forEach((m) => errors.push({ row: i + 2, message: m }));
    }
    if (!candidate) continue;

    const match = await findOrCreateCandidate({
      orgId: args.orgId,
      candidate,
    });

    insertedCandidateIds.push(match.candidateId);

    // Account-link: create or reuse the account_candidates row.
    const [accountCandidate] = await db
      .insert(accountCandidates)
      .values({
        accountId: args.accountId,
        candidateId: match.candidateId,
        primaryRecruiterId: args.uploadedBy ?? null,
        sourceUrl: candidate.linkedinUrl ?? candidate.resumeUrl ?? null,
        importStatus,
      })
      .onConflictDoNothing({
        target: [accountCandidates.accountId, accountCandidates.candidateId],
      })
      .returning({ id: accountCandidates.id, importStatus: accountCandidates.importStatus });

    let accountCandidateId: string;
    let linkImportStatus: ImportStatusValue;
    if (accountCandidate) {
      accountCandidateId = accountCandidate.id;
      linkImportStatus = accountCandidate.importStatus as ImportStatusValue;
    } else {
      // Existing link — keep it untouched (preserves the existing primary
      // recruiter, status, and import status).
      const [existing] = await db
        .select({
          id: accountCandidates.id,
          importStatus: accountCandidates.importStatus,
        })
        .from(accountCandidates)
        .where(
          and(
            eq(accountCandidates.accountId, args.accountId),
            eq(accountCandidates.candidateId, match.candidateId),
          ),
        )
        .limit(1);
      accountCandidateId = existing.id;
      linkImportStatus = existing.importStatus as ImportStatusValue;
    }

    insertedAccountCandidateIds.push(accountCandidateId);

    await db.insert(importBatchCandidates).values({
      importBatchId: batch.id,
      candidateId: match.candidateId,
      accountCandidateId,
      snapshot: mapped,
      matchStrength: match.strength,
    });

    if (match.strength === "weak_review" && match.weakMatchAgainst) {
      weakMatchCount++;
      await db.insert(candidateMergeSuggestions).values({
        orgId: args.orgId,
        candidateAId: match.candidateId,
        candidateBId: match.weakMatchAgainst,
        reason: match.weakReason ?? "weak match on name + location",
      });
    }

    insertedCandidates.push({
      id: match.candidateId,
      accountCandidateId,
      fullName:
        candidate.fullName ??
        [candidate.firstName, candidate.lastName].filter(Boolean).join(" ") ??
        candidate.email ??
        "Imported candidate",
      currentTitle: candidate.currentTitle,
      email: candidate.email,
      location: candidate.location,
      matchStrength: match.strength,
      importStatus: linkImportStatus,
    });
  }

  await db
    .update(importBatches)
    .set({
      status: errors.length ? "completed_with_errors" : "completed",
      errorLog: errors,
      rowCount: args.rows.length,
      updatedAt: new Date(),
    })
    .where(eq(importBatches.id, batch.id));

  return {
    importBatchId: batch.id,
    insertedCandidateIds,
    insertedAccountCandidateIds,
    weakMatchCount,
    errors,
    insertedCandidates,
  };
}

type MatchResult = {
  candidateId: string;
  strength: "strong" | "created" | "weak_review";
  weakMatchAgainst?: string;
  weakReason?: string;
};

function normEmail(v: string): string {
  return v.toLowerCase().trim();
}

function normLinkedin(v: string): string {
  // Normalize linkedin handles so https://linkedin.com/in/foo and
  // https://www.linkedin.com/in/foo/ collapse to the same key.
  return v
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "")
    .trim();
}

function normPhone(v: string): string {
  return v.replace(/[^0-9+]/g, "");
}

async function findOrCreateCandidate(args: {
  orgId: string;
  candidate: NormalizedCandidate;
}): Promise<MatchResult> {
  const { orgId, candidate } = args;

  // 1. Strong match: any shared identifier wins.
  const idents: Array<{
    kind: "email" | "linkedin" | "phone";
    value: string;
    normalized: string;
  }> = [];
  if (candidate.email) {
    idents.push({
      kind: "email",
      value: candidate.email,
      normalized: normEmail(candidate.email),
    });
  }
  if (candidate.linkedinUrl) {
    idents.push({
      kind: "linkedin",
      value: candidate.linkedinUrl,
      normalized: normLinkedin(candidate.linkedinUrl),
    });
  }
  if (candidate.phone) {
    const normalized = normPhone(candidate.phone);
    if (normalized.length >= 7) {
      idents.push({
        kind: "phone",
        value: candidate.phone,
        normalized,
      });
    }
  }

  for (const ident of idents) {
    const [hit] = await db
      .select({ candidateId: candidateIdentifiers.candidateId })
      .from(candidateIdentifiers)
      .where(
        and(
          eq(candidateIdentifiers.orgId, orgId),
          eq(candidateIdentifiers.kind, ident.kind),
          eq(candidateIdentifiers.normalizedValue, ident.normalized),
        ),
      )
      .limit(1);
    if (hit) {
      await mergeCandidateFields(hit.candidateId, candidate);
      await persistIdentifiers(orgId, hit.candidateId, idents);
      return { candidateId: hit.candidateId, strength: "strong" };
    }
  }

  // 2. Weak match: same full name + non-empty location overlap, no shared
  // identifier. We still create a fresh candidate (per the approved
  // policy) but record a merge suggestion.
  let weakMatchAgainst: string | undefined;
  let weakReason: string | undefined;
  if (candidate.fullName) {
    const possible = await db
      .select({
        id: candidates.id,
        location: candidates.location,
        email: candidates.email,
      })
      .from(candidates)
      .where(
        and(
          eq(candidates.orgId, orgId),
          eq(candidates.fullName, candidate.fullName),
        ),
      )
      .limit(5);
    const overlap = possible.find(
      (p) =>
        p.location &&
        candidate.location &&
        p.location.toLowerCase().split(/[, ]+/)[0] ===
          candidate.location.toLowerCase().split(/[, ]+/)[0],
    );
    if (overlap) {
      weakMatchAgainst = overlap.id;
      weakReason = `same full name "${candidate.fullName}" + same city prefix`;
    }
  }

  // 3. No strong match: insert fresh candidate.
  const [created] = await db
    .insert(candidates)
    .values({
      orgId,
      firstName: candidate.firstName,
      lastName: candidate.lastName,
      fullName: candidate.fullName,
      email: candidate.email,
      phone: candidate.phone,
      location: candidate.location,
      linkedinUrl: candidate.linkedinUrl,
      currentTitle: candidate.currentTitle,
      yearsExperience:
        candidate.yearsExperience != null
          ? String(candidate.yearsExperience)
          : null,
      desiredSalary:
        candidate.desiredSalary != null
          ? String(candidate.desiredSalary)
          : null,
      notes: candidate.notes,
      resumeUrl: candidate.resumeUrl,
    })
    .returning({ id: candidates.id });

  await persistIdentifiers(orgId, created.id, idents);

  return {
    candidateId: created.id,
    strength: weakMatchAgainst ? "weak_review" : "created",
    weakMatchAgainst,
    weakReason,
  };
}

async function persistIdentifiers(
  orgId: string,
  candidateId: string,
  idents: Array<{ kind: "email" | "linkedin" | "phone"; value: string; normalized: string }>,
) {
  if (!idents.length) return;
  await db
    .insert(candidateIdentifiers)
    .values(
      idents.map((i) => ({
        orgId,
        candidateId,
        kind: i.kind,
        value: i.value,
        normalizedValue: i.normalized,
        source: "import",
      })),
    )
    .onConflictDoNothing({
      target: [
        candidateIdentifiers.orgId,
        candidateIdentifiers.kind,
        candidateIdentifiers.normalizedValue,
      ],
    });
}

async function mergeCandidateFields(
  candidateId: string,
  c: NormalizedCandidate,
) {
  // Backfill missing canonical fields from the import without overwriting
  // existing data.
  const [existing] = await db
    .select()
    .from(candidates)
    .where(eq(candidates.id, candidateId))
    .limit(1);
  if (!existing) return;

  const updates: Partial<typeof existing> = {};
  if (!existing.firstName && c.firstName) updates.firstName = c.firstName;
  if (!existing.lastName && c.lastName) updates.lastName = c.lastName;
  if (!existing.fullName && c.fullName) updates.fullName = c.fullName;
  if (!existing.email && c.email) updates.email = c.email;
  if (!existing.phone && c.phone) updates.phone = c.phone;
  if (!existing.location && c.location) updates.location = c.location;
  if (!existing.linkedinUrl && c.linkedinUrl) updates.linkedinUrl = c.linkedinUrl;
  if (!existing.currentTitle && c.currentTitle) updates.currentTitle = c.currentTitle;
  if (!existing.yearsExperience && c.yearsExperience != null) {
    updates.yearsExperience = String(c.yearsExperience);
  }
  if (!existing.desiredSalary && c.desiredSalary != null) {
    updates.desiredSalary = String(c.desiredSalary);
  }
  if (!existing.notes && c.notes) updates.notes = c.notes;
  if (!existing.resumeUrl && c.resumeUrl) updates.resumeUrl = c.resumeUrl;

  if (Object.keys(updates).length) {
    await db
      .update(candidates)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(candidates.id, candidateId));
  }
}
