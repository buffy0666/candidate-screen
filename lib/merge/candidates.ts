import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  candidateIdentifiers,
  accountCandidates,
  accountCandidateCollaborators,
  importBatchCandidates,
  resumes,
  assessments,
  outreachDrafts,
  candidateMergeSuggestions,
} from "@/lib/db/schema";

export type MergeResult = {
  keepId: string;
  dropId: string;
  movedIdentifiers: number;
  mergedAccountLinks: number;
  relinkedAccountLinks: number;
  movedAssessments: number;
  movedResumes: number;
};

/**
 * Merge two canonical candidates in a single org. `keepId` becomes the
 * surviving record; `dropId` is removed after its context has been
 * transferred.
 *
 * Safety:
 * - org-scoped: both records must belong to the same org.
 * - identifiers: all unique identifiers from `drop` are re-parented to
 *   `keep`; duplicates are ignored via the unique index.
 * - per-account context: if both records are linked to the same account,
 *   the two links are fused (status / outreach / submission / notes
 *   preferred from `keep` but backfilled from `drop`; collaborators
 *   unioned; primary recruiter on `keep` wins if set).
 * - assessments/resumes/imports/outreach/merge-suggestions: re-parented.
 * - runs inside a single transaction so partial failure rolls back.
 */
export async function mergeCandidates(args: {
  orgId: string;
  keepId: string;
  dropId: string;
  suggestionId?: string;
}): Promise<MergeResult> {
  const { orgId, keepId, dropId, suggestionId } = args;
  if (keepId === dropId) {
    throw new Error("keep and drop must be different candidates");
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(candidates)
      .where(
        and(eq(candidates.orgId, orgId), inArray(candidates.id, [keepId, dropId])),
      );
    const keep = rows.find((r) => r.id === keepId);
    const drop = rows.find((r) => r.id === dropId);
    if (!keep || !drop) {
      throw new Error("one or both candidates not found in this workspace");
    }

    // 1. Backfill missing canonical fields on `keep` from `drop` (keep wins).
    const updates: Partial<typeof keep> = {};
    const copy = <K extends keyof typeof keep>(k: K) => {
      if (keep[k] == null && drop[k] != null) {
        (updates as Record<string, unknown>)[k as string] = drop[k];
      }
    };
    copy("firstName");
    copy("lastName");
    copy("fullName");
    copy("email");
    copy("phone");
    copy("location");
    copy("linkedinUrl");
    copy("currentTitle");
    copy("yearsExperience");
    copy("desiredSalary");
    copy("notes");
    copy("resumeUrl");
    if (Object.keys(updates).length) {
      await tx
        .update(candidates)
        .set({ ...updates, updatedAt: new Date() })
        .where(eq(candidates.id, keepId));
    }

    // 2. Re-parent identifiers: drop ones that collide with keep's, move
    // the rest. The unique index is (orgId, kind, normalizedValue) so
    // reassign candidateId only where it will not collide.
    const dropIdents = await tx
      .select()
      .from(candidateIdentifiers)
      .where(eq(candidateIdentifiers.candidateId, dropId));

    let movedIdentifiers = 0;
    for (const ident of dropIdents) {
      const [collision] = await tx
        .select({ id: candidateIdentifiers.id })
        .from(candidateIdentifiers)
        .where(
          and(
            eq(candidateIdentifiers.orgId, orgId),
            eq(candidateIdentifiers.kind, ident.kind),
            eq(candidateIdentifiers.normalizedValue, ident.normalizedValue),
            eq(candidateIdentifiers.candidateId, keepId),
          ),
        )
        .limit(1);
      if (collision) {
        await tx
          .delete(candidateIdentifiers)
          .where(eq(candidateIdentifiers.id, ident.id));
      } else {
        await tx
          .update(candidateIdentifiers)
          .set({ candidateId: keepId })
          .where(eq(candidateIdentifiers.id, ident.id));
        movedIdentifiers++;
      }
    }

    // 3. Per-account link reconciliation.
    const dropLinks = await tx
      .select()
      .from(accountCandidates)
      .where(eq(accountCandidates.candidateId, dropId));

    let mergedAccountLinks = 0;
    let relinkedAccountLinks = 0;

    for (const dropLink of dropLinks) {
      const [keepLink] = await tx
        .select()
        .from(accountCandidates)
        .where(
          and(
            eq(accountCandidates.accountId, dropLink.accountId),
            eq(accountCandidates.candidateId, keepId),
          ),
        )
        .limit(1);

      if (!keepLink) {
        // No existing link on keep for this account — re-parent.
        await tx
          .update(accountCandidates)
          .set({ candidateId: keepId, updatedAt: new Date() })
          .where(eq(accountCandidates.id, dropLink.id));
        relinkedAccountLinks++;
        continue;
      }

      // Both links exist — fuse them. `keep` wins on populated fields;
      // `drop` backfills what keep left empty.
      const linkUpdates: Partial<typeof keepLink> = {};
      if (!keepLink.primaryRecruiterId && dropLink.primaryRecruiterId) {
        linkUpdates.primaryRecruiterId = dropLink.primaryRecruiterId;
      }
      if (!keepLink.notes && dropLink.notes) linkUpdates.notes = dropLink.notes;
      if (!keepLink.fitSummary && dropLink.fitSummary) {
        linkUpdates.fitSummary = dropLink.fitSummary;
      }
      if (!keepLink.sourceUrl && dropLink.sourceUrl) {
        linkUpdates.sourceUrl = dropLink.sourceUrl;
      }
      // Pick the more advanced workflow state. Simple ordering per enum.
      const statusOrder = [
        "new",
        "sourced",
        "screening",
        "submitted",
        "placed",
        "rejected",
        "archived",
      ];
      const keepIdx = statusOrder.indexOf(keepLink.status);
      const dropIdx = statusOrder.indexOf(dropLink.status);
      if (dropIdx > keepIdx) linkUpdates.status = dropLink.status;

      if (Object.keys(linkUpdates).length) {
        await tx
          .update(accountCandidates)
          .set({ ...linkUpdates, updatedAt: new Date() })
          .where(eq(accountCandidates.id, keepLink.id));
      }

      // Union collaborators. Include drop's primary recruiter as a
      // collaborator on keep's link if they're not already the primary on
      // keep.
      const dropCollabs = await tx
        .select()
        .from(accountCandidateCollaborators)
        .where(
          eq(accountCandidateCollaborators.accountCandidateId, dropLink.id),
        );
      const collaboratorUserIds = new Set<string>(
        dropCollabs.map((c) => c.userId),
      );
      if (
        dropLink.primaryRecruiterId &&
        dropLink.primaryRecruiterId !==
          (linkUpdates.primaryRecruiterId ?? keepLink.primaryRecruiterId)
      ) {
        collaboratorUserIds.add(dropLink.primaryRecruiterId);
      }
      for (const userId of collaboratorUserIds) {
        await tx
          .insert(accountCandidateCollaborators)
          .values({ accountCandidateId: keepLink.id, userId })
          .onConflictDoNothing();
      }

      // Re-parent import_batch_candidates rows that still point to the
      // drop link.
      await tx
        .update(importBatchCandidates)
        .set({ accountCandidateId: keepLink.id, candidateId: keepId })
        .where(eq(importBatchCandidates.accountCandidateId, dropLink.id));

      // Drop link will cascade-delete its own collaborators when removed.
      await tx
        .delete(accountCandidates)
        .where(eq(accountCandidates.id, dropLink.id));
      mergedAccountLinks++;
    }

    // Any import_batch_candidates still pointing at dropId need their
    // candidateId rewritten (account-link already handled for reused
    // accounts above).
    await tx
      .update(importBatchCandidates)
      .set({ candidateId: keepId })
      .where(eq(importBatchCandidates.candidateId, dropId));

    // 4. Resumes: re-parent all.
    const movedResumes = (
      await tx
        .update(resumes)
        .set({ candidateId: keepId, updatedAt: new Date() })
        .where(eq(resumes.candidateId, dropId))
        .returning({ id: resumes.id })
    ).length;

    // 5. Assessments: re-parent, honoring the (candidateId, jdId,
    // promptVersion) unique constraint. Delete drop's duplicates.
    const dropAssessments = await tx
      .select()
      .from(assessments)
      .where(eq(assessments.candidateId, dropId));

    let movedAssessments = 0;
    for (const a of dropAssessments) {
      const [dup] = await tx
        .select({ id: assessments.id })
        .from(assessments)
        .where(
          and(
            eq(assessments.candidateId, keepId),
            eq(assessments.jobDescriptionId, a.jobDescriptionId),
            eq(assessments.promptVersion, a.promptVersion),
          ),
        )
        .limit(1);
      if (dup) {
        await tx.delete(assessments).where(eq(assessments.id, a.id));
      } else {
        await tx
          .update(assessments)
          .set({ candidateId: keepId, updatedAt: new Date() })
          .where(eq(assessments.id, a.id));
        movedAssessments++;
      }
    }

    // 6. Outreach drafts: re-parent.
    await tx
      .update(outreachDrafts)
      .set({ candidateId: keepId, updatedAt: new Date() })
      .where(eq(outreachDrafts.candidateId, dropId));

    // 7. Merge suggestions referencing the drop candidate: rewrite to keep,
    // or drop entries that would become self-references.
    await tx
      .delete(candidateMergeSuggestions)
      .where(
        and(
          eq(candidateMergeSuggestions.candidateAId, dropId),
          eq(candidateMergeSuggestions.candidateBId, keepId),
        ),
      );
    await tx
      .delete(candidateMergeSuggestions)
      .where(
        and(
          eq(candidateMergeSuggestions.candidateAId, keepId),
          eq(candidateMergeSuggestions.candidateBId, dropId),
        ),
      );
    await tx
      .update(candidateMergeSuggestions)
      .set({ candidateAId: keepId, updatedAt: new Date() })
      .where(eq(candidateMergeSuggestions.candidateAId, dropId));
    await tx
      .update(candidateMergeSuggestions)
      .set({ candidateBId: keepId, updatedAt: new Date() })
      .where(eq(candidateMergeSuggestions.candidateBId, dropId));

    // 8. Delete the drop candidate. Cascades handle any leftover rows.
    await tx.delete(candidates).where(eq(candidates.id, dropId));

    // 9. Mark the suggestion as merged if provided.
    if (suggestionId) {
      await tx
        .update(candidateMergeSuggestions)
        .set({ status: "merged", updatedAt: new Date() })
        .where(eq(candidateMergeSuggestions.id, suggestionId));
    }

    // De-dup any remaining self-referential merge suggestions created
    // above (safety net).
    await tx
      .delete(candidateMergeSuggestions)
      .where(
        sql`${candidateMergeSuggestions.candidateAId} = ${candidateMergeSuggestions.candidateBId}`,
      );

    return {
      keepId,
      dropId,
      movedIdentifiers,
      mergedAccountLinks,
      relinkedAccountLinks,
      movedAssessments,
      movedResumes,
    };
  });
}
