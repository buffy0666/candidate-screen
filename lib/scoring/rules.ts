import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  scoringRules,
  type ScoringFactorDefinition,
  type ScoringRulesConfig,
} from "@/lib/db/schema";

export const DEFAULT_SCORING_FACTORS: ScoringFactorDefinition[] = [
  {
    key: "skillsMatch",
    label: "Skills Match",
    weight: 25,
    description: "Coverage of the JD's required skills with concrete resume evidence.",
  },
  {
    key: "yearsExperience",
    label: "Years Experience",
    weight: 20,
    description: "Relevant years of experience against the job, not just raw tenure.",
  },
  {
    key: "titleSeniority",
    label: "Title Seniority",
    weight: 15,
    description: "Recent titles and seniority alignment with the JD's level and function.",
  },
  {
    key: "industryDomain",
    label: "Industry / Domain",
    weight: 15,
    description: "Overlap between the candidate's domain background and the JD's domain needs.",
  },
  {
    key: "qualifications",
    label: "Qualifications",
    weight: 15,
    description: "Hard requirements such as certifications, degrees, clearance, or work authorization when truly required.",
  },
  {
    key: "locationConstraint",
    label: "Location Constraint",
    weight: 5,
    description: "Only applies when the JD has a real onsite, hybrid, regional, or working-hours constraint.",
  },
  {
    key: "evidenceStrength",
    label: "Evidence Strength",
    weight: 5,
    description: "How specific, recent, and trustworthy the candidate evidence is.",
  },
];

export const DEFAULT_SCORING_METHODOLOGY =
  "Candidate scores are calculated as a weighted average of the configured factor scores. Only applicable factors count toward the total. Recommendations and gate status are not just a raw score shortcut, they also account for hard requirements, evidence quality, and confidence. Machine-imported candidates should default to Needs Update until a human verifies the record.";

export function defaultScoringRules(): ScoringRulesConfig {
  return {
    methodology: DEFAULT_SCORING_METHODOLOGY,
    factors: DEFAULT_SCORING_FACTORS,
  };
}

export function normalizeFactorKey(label: string): string {
  const cleaned = label
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!cleaned.length) return "factor";
  return cleaned
    .map((part, index) => {
      const lower = part.toLowerCase();
      return index === 0 ? lower : `${lower[0]?.toUpperCase() ?? ""}${lower.slice(1)}`;
    })
    .join("");
}

export function validateScoringRules(config: ScoringRulesConfig) {
  const errors: string[] = [];
  const factors = config.factors.map((factor) => ({
    ...factor,
    key: factor.key.trim(),
    label: factor.label.trim(),
    description: factor.description.trim(),
  }));

  if (!factors.length) {
    errors.push("At least one scoring factor is required.");
  }

  const seen = new Set<string>();
  for (const factor of factors) {
    if (!factor.label) errors.push("Every factor needs a label.");
    if (!factor.key) errors.push(`Factor \"${factor.label || "(new factor)"}\" needs a key.`);
    if (seen.has(factor.key)) {
      errors.push(`Factor key \"${factor.key}\" is duplicated.`);
    }
    seen.add(factor.key);
    if (!Number.isFinite(factor.weight) || factor.weight < 0) {
      errors.push(`Factor \"${factor.label || factor.key}\" must have a valid non-negative weight.`);
    }
  }

  const totalWeight = factors.reduce((sum, factor) => sum + factor.weight, 0);
  if (Math.round(totalWeight * 100) / 100 !== 100) {
    errors.push(`Factor weights must add up to 100. Current total: ${totalWeight}.`);
  }

  return {
    totalWeight,
    errors,
    isValid: errors.length === 0,
    normalized: {
      methodology: config.methodology.trim() || DEFAULT_SCORING_METHODOLOGY,
      factors,
    } satisfies ScoringRulesConfig,
  };
}

export async function getScoringRulesForAccount(accountId: string) {
  const [row] = await db
    .select({
      methodology: scoringRules.methodology,
      factors: scoringRules.factors,
    })
    .from(scoringRules)
    .where(eq(scoringRules.accountId, accountId))
    .limit(1);

  if (!row) return defaultScoringRules();

  const loaded: ScoringRulesConfig = {
    methodology: row.methodology,
    factors: Array.isArray(row.factors) ? row.factors : DEFAULT_SCORING_FACTORS,
  };
  const validation = validateScoringRules(loaded);
  return validation.isValid ? validation.normalized : defaultScoringRules();
}
