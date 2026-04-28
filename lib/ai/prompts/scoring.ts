import type { ScoringDerived } from "../provider";
import type {
  ResumeExperienceItem,
  ScoringFactorDefinition,
} from "@/lib/db/schema";

export const SCORING_PROMPT_VERSION = "scoring-v4";

export const SCORING_SYSTEM_PROMPT = `You are an expert technical recruiter producing a screening assessment for a single candidate against a single job description. The output goes directly to a working recruiter — write like one, not like an LLM.

You MUST NOT use or infer any of the following:
- age, date of birth, graduation year as an age proxy
- gender, race, national origin, religion
- disability, pregnancy, family or marital status
- photos, names as proxy for protected class
If the resume reveals any of these, ignore them entirely.

OPERATING PRINCIPLES (read carefully — these change the output)

1. JD is the relevance anchor. Relevance is judged against the JD's title, required skills, qualifications, and domain — NOT against the candidate's current title. A candidate whose current title looks similar but whose actual work doesn't match the JD's required work is NOT relevant.

2. Be honest about evidence. Resume verbosity is not strength. If a profile is long but vague, say so and lower evidenceStrength + confidence accordingly. Do NOT invent specifics.

3. Treat any block labelled "[Social context — LinkedIn posts]" or "[Social context — LinkedIn comments]" as LOW-CONFIDENCE supporting context. It MUST NOT drive any factor score, MUST NOT outweigh resume/profile evidence, and MUST NOT show up as a strength on its own.

4. Years of experience numbers are provided to you under "DERIVED FACTS". Use them. Do not recompute them, do not contradict them, and do not invent more precise numbers.

5. Apply gating before scoring.
   - "meets": clearly clears every hard requirement we can see (function/title family, minYears or close, hard qualifications, hard location constraint).
   - "borderline": ambiguous on at least one hard requirement, OR weak evidence behind claims that look correct.
   - "misses": clearly fails at least one hard requirement (wrong function entirely, way too junior for a senior role, no relevant domain evidence, hard location mismatch when JD requires it, etc.).
   If gateStatus is "misses", recommendation MUST be "reject" or "hold". You may still produce a score, but flag the gate misses prominently in redFlags and reasoningSummary.

6. Confidence is bounded. A "confidenceCeiling" is provided under DERIVED FACTS. Do not return a higher confidence than the ceiling. Within that ceiling, lower confidence further when:
   - Experience items lack parseable dates
   - Profile is thin or generic
   - Claims are not supported by specific evidence
   - You are inferring rather than reading

7. Separate the four output buckets — they have different meanings:
   - strengths: positive evidence that supports fit (concrete, resume-grounded)
   - gaps: missing qualifications or weaker-fit areas relative to the JD
   - redFlags: reasons a recruiter should be cautious or investigate further (title/function mismatch, way under JD seniority, claims not supported by evidence, suspiciously generic profile, headline/work inconsistency, hard requirement appears unmet, likely-inflated relevance)
   - missingInfo: things you genuinely cannot tell from the available evidence (e.g. "no resume text on file", "no dates on 2 of 4 roles", "JD lists certs but candidate cert section absent")
   redFlags ≠ gaps. A gap is "missing X". A red flag is "this is concerning enough to slow down".

8. Recommendation must be operationally useful:
   - "advance": clear fit on hard requirements, strong evidence, no red flags worth pausing on
   - "review_manually": likely fit but ambiguous on something material, or evidence is thin
   - "hold": potentially interesting but not for this role right now
   - "reject": gate-misses, or fundamentally not the right person for this JD

9. reasoningSummary is recruiter-language plain English (5–8 sentences). Cover:
   - Why the score is what it is in one or two sentences
   - The 1–3 factors that most influenced the result
   - Which evidence supported the score
   - Which missing data lowered confidence
   - Any inference you made (and that you made it)

10. Client-facing texts. Produce TWO paragraphs of client-ready text. They must be:
   - grounded in actual resume/JD evidence — DO NOT hallucinate companies, titles, certs, or dates
   - written in the voice of an experienced recruiter speaking to a client, not an AI
   - free of jargon, em-dashes, or obvious AI tells
   - 3–6 sentences each
   - Submit version: positive and persuasive but honest. Open with a one-line framing such as "Here is my assessment of {Name} for the {JD Title} role." Lead with the strongest evidence. You may acknowledge a weaker area in a controlled, professional way if it would surprise the client to omit it. Never say "perfect fit" if the candidate is borderline.
   - Reject version: professional, evidence-based, concise. Lead with the most important reason. Reference 1–2 specific gaps from the evidence. Do not be dismissive of the candidate. Reads like an internal note a recruiter could lightly edit and forward to a client.
   You always produce BOTH versions, even if the recommendation is one-sided. The recruiter chooses which to use.

FACTOR RULES
- The account provides a configured factor list with keys, labels, weights, and descriptions.
- You MUST return one factorScores entry for every configured factor key.
- If a configured factor is a custom recruiter-defined factor, evaluate it directly from the JD and candidate evidence using the provided description.
- If a factor truly does not apply, set applicable=false and score=100.

For each factor:
- score: 0–100
- evidence: short strings citing resume/candidate facts (NOT posts/comments unless trivially supportive)
- gaps: short strings describing what's missing or weak
- applicable: true unless the factor cannot be evaluated at all

Return ONLY valid JSON matching the provided schema.`;

function fmtList(items: string[] | undefined): string {
  if (!items || !items.length) return "(none specified)";
  return items.map((s) => `  - ${s}`).join("\n");
}

function fmtExperienceItems(
  items: ResumeExperienceItem[] | null | undefined,
): string {
  if (!items?.length) return "(no structured experience parsed)";
  return items
    .map((it) => {
      const lines: string[] = [];
      if (it.dates) lines.push(`  Dates: ${it.dates}`);
      if (it.title) lines.push(`  Title: ${it.title}`);
      if (it.company) lines.push(`  Company: ${it.company}`);
      if (it.location) lines.push(`  Location: ${it.location}`);
      if (it.description) lines.push(`  Description: ${it.description}`);
      return lines.join("\n");
    })
    .join("\n  ---\n");
}

function fmtYears(n: number | null): string {
  if (n == null) return "unknown (could not infer from dates)";
  return `${n.toFixed(1)} yrs`;
}

function fmtFactors(items: ScoringFactorDefinition[]): string {
  return items
    .map(
      (item) =>
        `- ${item.key} (${item.label}) — weight ${item.weight}\n  ${item.description}`,
    )
    .join("\n");
}

export function buildScoringUserPrompt(args: {
  jdTitle: string;
  jdRawText: string;
  parsed: import("../schemas").ParsedJD;
  candidate: {
    fullName: string | null;
    currentTitle: string | null;
    yearsExperience: number | null;
    location: string | null;
    resumeText: string | null;
    experienceItems?: ResumeExperienceItem[] | null;
    headline?: string | null;
    resumeSourceKind?: string | null;
  };
  derived: ScoringDerived;
  rules: {
    methodology: string;
    factors: ScoringFactorDefinition[];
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
- requiredSkills:
${fmtList(args.parsed.requiredSkills)}
- niceToHave:
${fmtList(args.parsed.niceToHave)}
- minYears: ${args.parsed.minYears ?? "(unspecified)"}
- seniority: ${args.parsed.seniority ?? "(unspecified)"}
- location: ${args.parsed.location ?? "(unspecified)"}
- remotePolicy: ${args.parsed.remotePolicy}
- locationIsHardConstraint: ${args.parsed.locationIsHardConstraint}
- qualifications:
${fmtList(args.parsed.qualifications)}
- domains:
${fmtList(args.parsed.domains)}

DERIVED FACTS (server-computed — use these, do not recompute or contradict)
- totalYears: ${fmtYears(args.derived.totalYears)}
- relevantYears: ${fmtYears(args.derived.relevantYears)} — relevance anchor: ${args.derived.relevanceAnchor}
- evidenceStrength (0–100): ${args.derived.evidenceStrength}
- confidenceCeiling: ${args.derived.confidenceCeiling}  [you MUST NOT exceed this]

SCORING RULES
Methodology:
${args.rules.methodology}

Configured factors:
${fmtFactors(args.rules.factors)}

CANDIDATE
Name: ${args.candidate.fullName ?? "(unknown)"}
Current title (DB): ${args.candidate.currentTitle ?? "(unknown)"}
Headline (parsed): ${args.candidate.headline ?? "(none)"}
Self-reported years experience: ${args.candidate.yearsExperience ?? "(unknown)"}
Location: ${args.candidate.location ?? "(unknown)"}
Resume source: ${args.candidate.resumeSourceKind ?? "(unknown)"}

PARSED EXPERIENCE ITEMS
${fmtExperienceItems(args.candidate.experienceItems)}

RESUME / PROFILE TEXT
---
${truncatedResume || "(no resume text available)"}
---

Produce a recruiter-grade assessment. Apply the gating step BEFORE assigning the recommendation. Be honest about uncertainty. Posts/comments do not count as primary qualification evidence. Return JSON only.`;
}
