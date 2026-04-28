import { z } from "zod";

export const FactorResultSchema = z.object({
  score: z.number().min(0).max(100),
  evidence: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  applicable: z.boolean().default(true),
});

export const FactorScoresSchema = z.record(FactorResultSchema).refine(
  (value) => Object.keys(value).length > 0,
  "At least one factor score is required",
);

export const RecommendationSchema = z.enum([
  "advance",
  "review_manually",
  "hold",
  "reject",
]);
export type Recommendation = z.infer<typeof RecommendationSchema>;

export const ConfidenceSchema = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const GateStatusSchema = z.enum(["meets", "borderline", "misses"]);
export type GateStatus = z.infer<typeof GateStatusSchema>;

export const ScoringResultSchema = z.object({
  factorScores: FactorScoresSchema,
  recommendation: RecommendationSchema,
  confidence: ConfidenceSchema,
  gateStatus: GateStatusSchema,
  strengths: z.array(z.string()).max(10).default([]),
  gaps: z.array(z.string()).max(10).default([]),
  redFlags: z.array(z.string()).max(10).default([]),
  missingInfo: z.array(z.string()).max(10).default([]),
  reasoningSummary: z.string().max(2000),
  clientSubmitText: z.string().max(3000),
  clientRejectText: z.string().max(3000),
});

export type ScoringResult = z.infer<typeof ScoringResultSchema>;

export const ParsedJDSchema = z.object({
  requiredSkills: z.array(z.string()).default([]),
  niceToHave: z.array(z.string()).default([]),
  minYears: z.number().nullable(),
  seniority: z.string().nullable(),
  location: z.string().nullable(),
  remotePolicy: z.enum(["onsite", "hybrid", "remote", "unspecified"]),
  workingHours: z.string().nullable(),
  locationIsHardConstraint: z.boolean(),
  qualifications: z.array(z.string()).default([]),
  domains: z.array(z.string()).default([]),
});

export type ParsedJD = z.infer<typeof ParsedJDSchema>;

export const OutreachResultSchema = z.object({
  subjectOptions: z.array(z.string()).min(2).max(5),
  primaryEmail: z.string().min(50),
  followupEmail: z.string().min(20),
  personalizationBullets: z.array(z.string()).min(1).max(8),
});

export type OutreachResult = z.infer<typeof OutreachResultSchema>;
