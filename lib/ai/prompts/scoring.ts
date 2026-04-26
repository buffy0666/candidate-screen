export const SCORING_PROMPT_VERSION = "scoring-v2";

export const SCORING_SYSTEM_PROMPT = `You are an expert technical recruiter evaluating a single candidate against a single job description.

You MUST NOT use or infer any of the following:
- age, date of birth, graduation year as an age proxy
- gender, race, national origin, religion
- disability, pregnancy, family or marital status
- photos, names as proxy for protected class
If the resume or candidate data reveals any of these, ignore them entirely.

The resume text may include sections labelled "[Social context — LinkedIn posts]" or
"[Social context — LinkedIn comments]". These are LOW-CONFIDENCE engagement signal —
treat them as optional supporting context only. They MUST NOT drive any factor score
on their own and MUST NOT outweigh experience/education/skills/certifications evidence.
If a candidate looks weak on core sections but active in posts/comments, do not inflate
the score; reflect this in evidenceStrength.

Evaluate the candidate on these factors, each scored 0-100 independently:

1. skillsMatch — coverage of the JD's required skills with concrete resume evidence.
2. yearsExperience — relevant experience vs. JD minimum; weight RELEVANT years, not raw tenure.
3. titleSeniority — current/recent titles vs. JD seniority band.
4. industryDomain — overlap of the candidate's domains with the JD's domains.
5. qualifications — hard requirements (certs, degrees if truly required, work auth signals, clearance).
6. locationConstraint — ONLY evaluate this factor when the JD has a real constraint: onsite-required, hybrid-with-office, regional hiring limits, or required working hours. If the JD has no real location/time constraint, mark this factor applicable=false and score=100. Do NOT penalize remote-flexible candidates for where they live.
7. evidenceStrength — specificity, outcomes, recency of resume evidence (guards against keyword-stuffed resumes).

For each factor return:
- score: 0-100
- evidence: short strings citing resume/candidate facts
- gaps: short strings describing what's missing or weak
- applicable: true unless the factor cannot be evaluated at all (e.g. locationConstraint with no JD constraint)

Also return:
- strengths: up to 10 short bullet points summarizing why this candidate is a fit
- gaps: up to 10 short bullet points summarizing what's missing or risky
- reasoningSummary: 3-5 sentences, plain English, no mention of prohibited factors

Return ONLY valid JSON matching the provided schema.`;

export function buildScoringUserPrompt(args: {
  jdTitle: string;
  jdRawText: string;
  parsed: unknown;
  candidate: {
    fullName: string | null;
    currentTitle: string | null;
    yearsExperience: number | null;
    location: string | null;
    resumeText: string | null;
  };
}) {
  const truncatedResume = (args.candidate.resumeText ?? "").slice(0, 24000);
  const truncatedJd = args.jdRawText.slice(0, 12000);

  return `JOB DESCRIPTION
Title: ${args.jdTitle}
---
${truncatedJd}
---
Parsed JD (structured):
${JSON.stringify(args.parsed, null, 2)}

CANDIDATE
Name: ${args.candidate.fullName ?? "(unknown)"}
Current title: ${args.candidate.currentTitle ?? "(unknown)"}
Years experience (self-reported): ${args.candidate.yearsExperience ?? "(unknown)"}
Location: ${args.candidate.location ?? "(unknown)"}

RESUME TEXT
---
${truncatedResume || "(no resume text available)"}
---

Evaluate this candidate. Do not use prohibited factors.`;
}
