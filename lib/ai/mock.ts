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

    const builtinFactorScores = {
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
          : ["JD has no hard location constraint - factor skipped"],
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

    const genericScore = Math.round(
      (skillsScore + yearsScore + titleScore + domainScore + qualScore + evidenceScore) /
        6,
    );

    const factorScores = Object.fromEntries(
      input.rules.factors.map((factor) => {
        const builtin = builtinFactorScores[
          factor.key as keyof typeof builtinFactorScores
        ];
        if (builtin) return [factor.key, builtin];
        return [
          factor.key,
          {
            score: genericScore,
            evidence: [`Custom factor: ${factor.label}`],
            gaps: [
              `Mock provider used a generic fallback for ${factor.label}. Use a real AI provider for richer judgment.`,
            ],
            applicable: true,
          },
        ];
      }),
    );

    const relYears = input.derived.relevantYears;
    const totYears = input.derived.totalYears;
    const minYears = input.jd.parsed.minYears ?? 0;
    const meetsYears = relYears == null ? null : relYears >= minYears;
    const clearMiss =
      meetsYears === false || (required.length > 0 && matched === 0);
    const gateStatus: "meets" | "borderline" | "misses" = clearMiss
      ? "misses"
      : meetsYears && skillsScore >= 60
        ? "meets"
        : "borderline";
    const recommendation: "advance" | "review_manually" | "hold" | "reject" =
      gateStatus === "misses"
        ? "reject"
        : gateStatus === "meets" && skillsScore >= 70
          ? "advance"
          : "review_manually";
    const name = input.candidate.fullName ?? "the candidate";
    const submitOpener = `Here is my assessment of ${name} for the ${input.jd.title} role.`;
    const rejectOpener = `Quick note on ${name} for the ${input.jd.title} role.`;

    return {
      value: {
        factorScores,
        recommendation,
        confidence: input.derived.confidenceCeiling,
        gateStatus,
        strengths: [
          matched > 0
            ? `Matched ${matched}/${required.length} required skills`
            : "Baseline candidate profile",
          input.candidate.currentTitle
            ? `Currently ${input.candidate.currentTitle}`
            : "Title not specified",
          relYears != null ? `Relevant experience: ${relYears.toFixed(1)} yrs` : "",
        ].filter(Boolean),
        gaps:
          matched < required.length
            ? [`Missing required skills: ${required.slice(matched).join(", ") || "n/a"}`]
            : [],
        redFlags: clearMiss
          ? [
              required.length > 0 && matched === 0
                ? "No required-skill evidence found in resume"
                : `Below JD minimum: ${minYears} yrs required, ~${(relYears ?? 0).toFixed(1)} relevant`,
            ]
          : [],
        missingInfo: !resume
          ? ["No resume / profile text on file"]
          : input.candidate.experienceItems?.length
            ? []
            : ["Could not parse structured experience items"],
        reasoningSummary: `${name} ${meetsYears === false ? "appears to fall short of the JD's minimum experience" : "looks plausibly aligned with the JD"}. Based on a ${matched}/${required.length || 0} required-skill overlap, ~${(relYears ?? 0).toFixed(1)} relevant years, and a ${input.derived.evidenceStrength}/100 evidence strength reading. Mock provider — switch to anthropic for a real evaluation.`,
        clientSubmitText: `${submitOpener} ${name} brings approximately ${(relYears ?? totYears ?? 0).toFixed(1)} years of relevant experience and shows overlap with the role's required skills (${matched}/${required.length || 0}). The strongest evidence is in ${input.candidate.currentTitle ?? "their current scope of work"}. Where the profile is thinner we can confirm in a screening conversation, but on paper this looks worth a closer look.`,
        clientRejectText: `${rejectOpener} After reviewing the profile against the requirements, this isn't a fit for this search. ${clearMiss ? `The most material gap is around ${required.length > 0 && matched === 0 ? "core required skills, where we did not find supporting evidence in the work history" : "the years-of-experience bar"}.` : "The profile shows partial overlap but the strongest evidence sits outside the JD's core requirements."} Happy to keep them in mind for adjacent searches if useful.`,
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
