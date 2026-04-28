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
import { getScoringRulesForAccount } from "./rules";
import type {
  ParsedJD,
  ResumeProfile,
  ResumeExperienceItem,
} from "@/lib/db/schema";
import { buildScoringText } from "@/lib/parsing/linkedin-text";
import {
  buildJdAnchor,
  relevantWorkMonthsAgainstJd,
  totalWorkMonths,
} from "@/lib/parsing/experience-stats";
import type {
  Confidence,
  Recommendation,
  GateStatus,
} from "@/lib/ai/schemas";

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

// Pull the structured profile alongside extracted text. Scoring uses the
// LinkedIn-prioritised text view when available so social context can't
// dominate, and feeds parsed experience items into deterministic year math
// + the model prompt.
type LatestResume = {
  text: string | null;
  profile: ResumeProfile | null;
  sourceKind: string;
};

async function latestResume(candidateId: string): Promise<LatestResume | null> {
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

  let text = row.text;
  if (row.sourceKind === "linkedin_text" && row.profile) {
    const built = buildScoringText(row.profile as ResumeProfile);
    if (built) text = built;
  }
  return {
    text: text ?? null,
    profile: (row.profile as ResumeProfile | null) ?? null,
    sourceKind: row.sourceKind,
  };
}

// 0–100 evidence-strength heuristic. Inputs are deliberately deterministic so
// that two reviewers see the same number for the same data.
function evidenceStrength(args: {
  resumeText: string | null;
  experienceItems: ResumeExperienceItem[] | null | undefined;
  hasResume: boolean;
}): number {
  let s = 0;
  if (args.hasResume) s += 25;
  const len = (args.resumeText ?? "").length;
  if (len >= 8000) s += 35;
  else if (len >= 3000) s += 25;
  else if (len >= 1000) s += 15;
  else if (len >= 300) s += 8;
  const items = args.experienceItems ?? [];
  if (items.length >= 4) s += 25;
  else if (items.length >= 2) s += 18;
  else if (items.length >= 1) s += 10;
  const datedItems = items.filter((it) => /\d{4}/.test(it.dates ?? "")).length;
  if (items.length > 0) {
    const ratio = datedItems / items.length;
    s += Math.round(ratio * 15);
  }
  return Math.min(100, s);
}

function confidenceCeiling(es: number, hasResume: boolean): Confidence {
  if (!hasResume) return "low";
  if (es >= 70) return "high";
  if (es >= 45) return "medium";
  return "low";
}

// Confidence comes back from the model. Clamp to the deterministic ceiling so
// a confident-sounding LLM can't overstate certainty when the evidence is
// thin.
const CONF_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };
function clampConfidence(model: Confidence, ceiling: Confidence): Confidence {
  return CONF_RANK[model] <= CONF_RANK[ceiling] ? model : ceiling;
}

// Recommendation is reconciled with the gate. A "misses" gate cannot result
// in "advance"; an "advance" with poor score cannot stand. We keep the
// model's call when consistent and clamp otherwise.
function reconcileRecommendation(args: {
  modelRec: Recommendation;
  gate: GateStatus;
  score: number;
}): Recommendation {
  if (args.gate === "misses") {
    return args.modelRec === "reject" ? "reject" : "hold";
  }
  if (args.modelRec === "advance" && args.score < 60) return "review_manually";
  return args.modelRec;
}

export async function scoreCandidateAgainstJd(args: {
  orgId: string;
  accountId: string;
  candidateId: string;
  jobDescriptionId: string;
  importBatchId?: string;
}) {
  const provider = await getProvider();
  const rules = await getScoringRulesForAccount(args.accountId);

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

  const resume = await latestResume(candidate.id);
  const experienceItems = resume?.profile?.experienceItems ?? null;
  const headline = resume?.profile?.headline ?? null;

  // Deterministic facts the model sees as ground truth.
  const totalMonths = totalWorkMonths(experienceItems);
  const anchor = buildJdAnchor({ title: jd.title, parsed });
  const relevantMonths = relevantWorkMonthsAgainstJd(
    experienceItems,
    anchor.tokens,
  );
  const totalYears = totalMonths != null ? totalMonths / 12 : null;
  const relevantYears = relevantMonths != null ? relevantMonths / 12 : null;
  const es = evidenceStrength({
    resumeText: resume?.text ?? null,
    experienceItems,
    hasResume: !!resume?.text,
  });
  const ceiling = confidenceCeiling(es, !!resume?.text);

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
      resumeText: resume?.text ?? null,
      experienceItems,
      headline,
      resumeSourceKind: resume?.sourceKind ?? null,
    },
    derived: {
      totalYears,
      relevantYears,
      relevanceAnchor: anchor.label,
      evidenceStrength: es,
      confidenceCeiling: ceiling,
    },
    rules,
  });

  const score = aggregateScore(result.value.factorScores, rules.factors);
  const label = labelForScore(score);

  const clampedConfidence = clampConfidence(result.value.confidence, ceiling);
  const reconciledRec = reconcileRecommendation({
    modelRec: result.value.recommendation,
    gate: result.value.gateStatus,
    score,
  });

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
    recommendation: reconciledRec,
    confidence: clampedConfidence,
    gateStatus: result.value.gateStatus,
    totalYears: totalYears != null ? String(totalYears.toFixed(2)) : null,
    relevantYears:
      relevantYears != null ? String(relevantYears.toFixed(2)) : null,
    strengths: result.value.strengths,
    gaps: result.value.gaps,
    redFlags: result.value.redFlags,
    missingInfo: result.value.missingInfo,
    factorScores: result.value.factorScores,
    reasoningSummary: result.value.reasoningSummary,
    clientSubmitText: result.value.clientSubmitText,
    clientRejectText: result.value.clientRejectText,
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
    return { id: existing[0].id, score, label, recommendation: reconciledRec };
  }

  const [inserted] = await db
    .insert(assessments)
    .values(row)
    .returning({ id: assessments.id });
  return { id: inserted.id, score, label, recommendation: reconciledRec };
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
