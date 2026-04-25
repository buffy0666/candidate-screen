import type { FactorScores } from "@/lib/db/schema";

export const FACTOR_WEIGHTS = {
  skillsMatch: 25,
  yearsExperience: 20,
  titleSeniority: 15,
  industryDomain: 15,
  qualifications: 15,
  locationConstraint: 5,
  evidenceStrength: 5,
} as const;

export type ScoreLabel = "great" | "good" | "fair" | "poor";

export function labelForScore(score: number): ScoreLabel {
  if (score >= 80) return "great";
  if (score >= 65) return "good";
  if (score >= 45) return "fair";
  return "poor";
}

export function aggregateScore(factors: FactorScores): number {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const [key, weight] of Object.entries(FACTOR_WEIGHTS) as [
    keyof FactorScores,
    number,
  ][]) {
    const f = factors[key];
    if (!f || !f.applicable) continue;
    weightedSum += f.score * weight;
    totalWeight += weight;
  }
  if (totalWeight === 0) return 0;
  return Math.round((weightedSum / totalWeight) * 100) / 100;
}
