import type {
  ScoringResult,
  ParsedJD,
  OutreachResult,
} from "./schemas";
import type {
  ResumeExperienceItem,
  ScoringRulesConfig,
} from "@/lib/db/schema";

export type CandidateForScoring = {
  id: string;
  fullName: string | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  location: string | null;
  resumeText: string | null;
  // Optional structured profile inputs — when present, the model is given a
  // far richer view of work history and we can compute deterministic totals
  // server-side rather than asking the model to estimate them.
  experienceItems?: ResumeExperienceItem[] | null;
  headline?: string | null;
  resumeSourceKind?: string | null;
};

// Server-computed deterministic facts. These are passed to the prompt so the
// model uses them as ground truth and doesn't fabricate years of experience.
export type ScoringDerived = {
  totalYears: number | null;
  relevantYears: number | null;
  // Anchor used for the relevance calc (typically the JD title plus its
  // distinguishing required-skill / domain tokens). Surfaced to the model
  // and to the UI so reviewers can see what we filtered on.
  relevanceAnchor: string;
  // 0–100 evidence strength heuristic. Drives the confidence ceiling.
  evidenceStrength: number;
  // Hard cap the model is told to respect for confidence: "high" | "medium" |
  // "low". When the candidate has thin/no profile text we cap at "low".
  confidenceCeiling: "high" | "medium" | "low";
};

export type ScoringInput = {
  jd: {
    title: string;
    rawText: string;
    parsed: ParsedJD;
  };
  candidate: CandidateForScoring;
  derived: ScoringDerived;
  rules: ScoringRulesConfig;
};

export type OutreachInput = {
  candidate: {
    id: string;
    fullName: string | null;
    firstName: string | null;
    currentTitle: string | null;
    yearsExperience: number | null;
    location: string | null;
    linkedinUrl: string | null;
    resumeText: string | null;
  };
  opportunity: {
    title: string;
    company: string | null;
    summary: string;
  };
  tone: "warm" | "direct" | "formal";
  recruiterName: string;
  recruiterCompany: string;
};

export type ProviderCallMeta = {
  provider: string;
  model: string;
  promptVersion: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costUsd: number | null;
  rawResponse: unknown;
};

export type ProviderResult<T> = {
  value: T;
  meta: ProviderCallMeta;
};

export interface LLMProvider {
  name: string;
  scoreCandidate(input: ScoringInput): Promise<ProviderResult<ScoringResult>>;
  extractJobDescription(rawText: string): Promise<ProviderResult<ParsedJD>>;
  draftOutreach(input: OutreachInput): Promise<ProviderResult<OutreachResult>>;
}
