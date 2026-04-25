import type {
  ScoringResult,
  ParsedJD,
  OutreachResult,
} from "./schemas";

export type CandidateForScoring = {
  id: string;
  fullName: string | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  location: string | null;
  resumeText: string | null;
};

export type ScoringInput = {
  jd: {
    title: string;
    rawText: string;
    parsed: ParsedJD;
  };
  candidate: CandidateForScoring;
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
