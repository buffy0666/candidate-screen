import type { FactorScores, ScoringFactorDefinition } from "@/lib/db/schema";
import { DEFAULT_SCORING_FACTORS } from "./rules";

export type ScoreLabel = "great" | "good" | "fair" | "poor";

export function labelForScore(score: number): ScoreLabel {
  if (score >= 80) return "great";
  if (score >= 65) return "good";
  if (score >= 45) return "fair";
  return "poor";
}

export function aggregateScore(
  factors: FactorScores,
  weights: ScoringFactorDefinition[] = DEFAULT_SCORING_FACTORS,
): number {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const factor of weights) {
    const result = factors[factor.key];
    if (!result || !result.applicable) continue;
    weightedSum += result.score * factor.weight;
    totalWeight += factor.weight;
  }

  if (totalWeight === 0) return 0;
  return Math.round((weightedSum / totalWeight) * 100) / 100;
}
