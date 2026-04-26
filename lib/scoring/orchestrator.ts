import { eq, and, desc } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  assessments,
  candidates,
  jobDescriptions,
  resumes,
} from "@/lib/db/schema";
import { getProvider } from "@/lib/ai/factory";
import { aggregateScore, labelForScore } from "./rubric";
import type { ParsedJD, ResumeProfile } from "@/lib/db/schema";
import { buildScoringText } from "@/lib/parsing/linkedin-text";

const DEFAULT_CONCURRENCY = 5;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = idx++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function latestResumeText(candidateId: string): Promise<string | null> {
  const rows = await db
    .select({
      text: resumes.extractedText,
      profile: resumes.profile,
      sourceKind: resumes.sourceKind,
    })
    .from(resumes)
    .where(eq(resumes.candidateId, candidateId))
    .orderBy(desc(resumes.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  // For LinkedIn-derived profiles we feed the model a prioritised view that
  // puts core sections first and labels posts/comments as lower-confidence
  // social context, so engagement noise can't dominate scoring.
  if (row.sourceKind === "linkedin_text" && row.profile) {
    const built = buildScoringText(row.profile as ResumeProfile);
    if (built) return built;
  }
  return row.text ?? null;
}

export async function scoreCandidateAgainstJd(args: {
  orgId: string;
  accountId: string;
  candidateId: string;
  jobDescriptionId: string;
  importBatchId?: string;
}) {
  const provider = await getProvider();

  const [candidate] = await db
    .select()
    .from(candidates)
    .where(eq(candidates.id, args.candidateId))
    .limit(1);
  if (!candidate) throw new Error("candidate not found");

  const [jd] = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, args.jobDescriptionId))
    .limit(1);
  if (!jd) throw new Error("job description not found");

  let parsed: ParsedJD | null = jd.parsed;
  if (!parsed) {
    const extracted = await provider.extractJobDescription(jd.rawText);
    parsed = extracted.value;
    await db
      .update(jobDescriptions)
      .set({ parsed, updatedAt: new Date() })
      .where(eq(jobDescriptions.id, jd.id));
  }

  const resumeText = await latestResumeText(candidate.id);

  const result = await provider.scoreCandidate({
    jd: { title: jd.title, rawText: jd.rawText, parsed },
    candidate: {
      id: candidate.id,
      fullName: candidate.fullName,
      currentTitle: candidate.currentTitle,
      yearsExperience: candidate.yearsExperience
        ? Number(candidate.yearsExperience)
        : null,
      location: candidate.location,
      resumeText,
    },
  });

  const score = aggregateScore(result.value.factorScores);
  const label = labelForScore(score);

  const existing = await db
    .select({ id: assessments.id })
    .from(assessments)
    .where(
      and(
        eq(assessments.candidateId, candidate.id),
        eq(assessments.jobDescriptionId, jd.id),
        eq(assessments.promptVersion, result.meta.promptVersion),
      ),
    )
    .limit(1);

  const row = {
    orgId: args.orgId,
    accountId: args.accountId,
    candidateId: candidate.id,
    jobDescriptionId: jd.id,
    importBatchId: args.importBatchId ?? null,
    provider: result.meta.provider,
    model: result.meta.model,
    promptVersion: result.meta.promptVersion,
    score: String(score),
    label,
    strengths: result.value.strengths,
    gaps: result.value.gaps,
    factorScores: result.value.factorScores,
    reasoningSummary: result.value.reasoningSummary,
    rawResponse: result.meta.rawResponse as object,
    tokensIn: result.meta.tokensIn,
    tokensOut: result.meta.tokensOut,
    latencyMs: result.meta.latencyMs,
    costUsd:
      result.meta.costUsd != null ? String(result.meta.costUsd) : null,
    status: "ok" as const,
    errorMessage: null,
    updatedAt: new Date(),
  };

  if (existing[0]) {
    await db
      .update(assessments)
      .set(row)
      .where(eq(assessments.id, existing[0].id));
    return { id: existing[0].id, score, label };
  }

  const [inserted] = await db
    .insert(assessments)
    .values(row)
    .returning({ id: assessments.id });
  return { id: inserted.id, score, label };
}

export async function scoreBatch(args: {
  orgId: string;
  accountId: string;
  candidateIds: string[];
  jobDescriptionId: string;
  importBatchId?: string;
  concurrency?: number;
}) {
  return mapWithConcurrency(
    args.candidateIds,
    args.concurrency ?? DEFAULT_CONCURRENCY,
    async (candidateId) => {
      try {
        return await scoreCandidateAgainstJd({
          orgId: args.orgId,
          accountId: args.accountId,
          candidateId,
          jobDescriptionId: args.jobDescriptionId,
          importBatchId: args.importBatchId,
        });
      } catch (err) {
        return {
          candidateId,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );
}
