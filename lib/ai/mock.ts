import type {
  LLMProvider,
  ProviderResult,
  ScoringInput,
  OutreachInput,
} from "./provider";
import type { ScoringResult, ParsedJD, OutreachResult } from "./schemas";
import { SCORING_PROMPT_VERSION } from "./prompts/scoring";
import { JD_EXTRACT_PROMPT_VERSION } from "./prompts/jd-extract";
import { OUTREACH_PROMPT_VERSION } from "./prompts/outreach";

function countOverlap(a: string, keywords: string[]): number {
  const haystack = a.toLowerCase();
  return keywords.filter((k) => haystack.includes(k.toLowerCase())).length;
}

function buildMeta(provider: string, promptVersion: string, started: number) {
  return {
    provider,
    model: "mock-1",
    promptVersion,
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: Date.now() - started,
    costUsd: 0,
    rawResponse: { mock: true },
  };
}

export class MockProvider implements LLMProvider {
  name = "mock";

  async scoreCandidate(
    input: ScoringInput,
  ): Promise<ProviderResult<ScoringResult>> {
    const started = Date.now();
    const resume = input.candidate.resumeText ?? "";
    const required = input.jd.parsed.requiredSkills ?? [];
    const matched = countOverlap(resume, required);
    const skillsScore =
      required.length > 0
        ? Math.round((matched / required.length) * 100)
        : 60;

    const yearsDelta =
      input.jd.parsed.minYears != null && input.candidate.yearsExperience != null
        ? input.candidate.yearsExperience - input.jd.parsed.minYears
        : 0;
    const yearsScore = Math.max(
      0,
      Math.min(100, 70 + Math.round(yearsDelta * 8)),
    );

    const titleScore = input.candidate.currentTitle ? 70 : 40;
    const domainScore = 60;
    const qualScore = 70;
    const evidenceScore = resume.length > 600 ? 72 : 45;

    const locationApplicable = input.jd.parsed.locationIsHardConstraint;
    const locationScore = locationApplicable ? 65 : 100;

    const factorScores = {
      skillsMatch: {
        score: skillsScore,
        evidence: required
          .filter((k) => resume.toLowerCase().includes(k.toLowerCase()))
          .slice(0, 5),
        gaps: required
          .filter((k) => !resume.toLowerCase().includes(k.toLowerCase()))
          .slice(0, 5),
        applicable: true,
      },
      yearsExperience: {
        score: yearsScore,
        evidence: input.candidate.yearsExperience
          ? [`Self-reported ${input.candidate.yearsExperience} years`]
          : [],
        gaps: [],
        applicable: true,
      },
      titleSeniority: {
        score: titleScore,
        evidence: input.candidate.currentTitle
          ? [`Current: ${input.candidate.currentTitle}`]
          : [],
        gaps: [],
        applicable: true,
      },
      industryDomain: {
        score: domainScore,
        evidence: [],
        gaps: [],
        applicable: true,
      },
      qualifications: {
        score: qualScore,
        evidence: [],
        gaps: [],
        applicable: true,
      },
      locationConstraint: {
        score: locationScore,
        evidence: locationApplicable
          ? [`JD location constraint: ${input.jd.parsed.location ?? "n/a"}`]
          : ["JD has no hard location constraint — factor skipped"],
        gaps: [],
        applicable: locationApplicable,
      },
      evidenceStrength: {
        score: evidenceScore,
        evidence:
          resume.length > 600
            ? ["Resume contains substantive prose"]
            : [],
        gaps: resume.length <= 600 ? ["Resume text is short or missing"] : [],
        applicable: true,
      },
    };

    return {
      value: {
        factorScores,
        strengths: [
          matched > 0
            ? `Matched ${matched}/${required.length} required skills`
            : "Baseline candidate profile",
          input.candidate.currentTitle
            ? `Currently ${input.candidate.currentTitle}`
            : "Title not specified",
        ],
        gaps:
          matched < required.length
            ? [`Missing: ${required.slice(matched).join(", ") || "n/a"}`]
            : [],
        reasoningSummary:
          "Mock scoring result. Replace AI_PROVIDER=mock with anthropic for a real evaluation.",
      },
      meta: buildMeta("mock", SCORING_PROMPT_VERSION, started),
    };
  }

  async extractJobDescription(
    rawText: string,
  ): Promise<ProviderResult<ParsedJD>> {
    const started = Date.now();
    const lower = rawText.toLowerCase();
    const onsite = /onsite|on-site|in office|in-office/.test(lower);
    const hybrid = /hybrid/.test(lower);
    const remote = /remote/.test(lower);
    const remotePolicy: ParsedJD["remotePolicy"] = onsite
      ? "onsite"
      : hybrid
        ? "hybrid"
        : remote
          ? "remote"
          : "unspecified";

    return {
      value: {
        requiredSkills: [],
        niceToHave: [],
        minYears: null,
        seniority: null,
        location: null,
        remotePolicy,
        workingHours: null,
        locationIsHardConstraint: onsite || hybrid,
        qualifications: [],
        domains: [],
      },
      meta: buildMeta("mock", JD_EXTRACT_PROMPT_VERSION, started),
    };
  }

  async draftOutreach(
    input: OutreachInput,
  ): Promise<ProviderResult<OutreachResult>> {
    const started = Date.now();
    const name = input.candidate.firstName ?? input.candidate.fullName ?? "there";
    const title = input.candidate.currentTitle ?? "your current role";
    return {
      value: {
        subjectOptions: [
          `Quick note about ${input.opportunity.title}`,
          `Your background in ${title} — fit for ${input.opportunity.company ?? input.recruiterCompany}?`,
          `Exploring a ${input.opportunity.title} role`,
        ],
        primaryEmail: `Hi ${name},\n\nI came across your background and thought a ${input.opportunity.title} role at ${input.opportunity.company ?? input.recruiterCompany} might be worth a quick conversation. Based on your work as ${title}, there's real overlap with what the team is building.\n\n${input.opportunity.summary}\n\nOpen to a 15-minute chat this week?\n\nBest,\n${input.recruiterName}`,
        followupEmail: `Hi ${name}, circling back on the ${input.opportunity.title} note above — happy to share more detail if timing's better now.`,
        personalizationBullets: [
          `current title: ${title}`,
          `years experience: ${input.candidate.yearsExperience ?? "unknown"}`,
          `location: ${input.candidate.location ?? "unknown"}`,
        ],
      },
      meta: buildMeta("mock", OUTREACH_PROMPT_VERSION, started),
    };
  }
}
