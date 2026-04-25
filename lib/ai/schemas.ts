import { z } from "zod";

export const FactorResultSchema = z.object({
  score: z.number().min(0).max(100),
  evidence: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  applicable: z.boolean().default(true),
});

export const FactorScoresSchema = z.object({
  skillsMatch: FactorResultSchema,
  yearsExperience: FactorResultSchema,
  titleSeniority: FactorResultSchema,
  industryDomain: FactorResultSchema,
  qualifications: FactorResultSchema,
  locationConstraint: FactorResultSchema,
  evidenceStrength: FactorResultSchema,
});

export const ScoringResultSchema = z.object({
  factorScores: FactorScoresSchema,
  strengths: z.array(z.string()).max(10),
  gaps: z.array(z.string()).max(10),
  reasoningSummary: z.string().max(2000),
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
