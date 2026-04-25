export const JD_EXTRACT_PROMPT_VERSION = "jd-extract-v1";

export const JD_EXTRACT_SYSTEM_PROMPT = `You extract structured fields from a job description for downstream candidate scoring.

Be strict about the difference between real constraints and soft preferences:
- locationIsHardConstraint=true ONLY if the JD says onsite-required, hybrid with named office, regional hiring limits, specific timezone required, or working-hours overlap required.
- If the JD says remote-friendly, remote-global, or does not mention location meaningfully, set locationIsHardConstraint=false.

remotePolicy:
- "onsite": must be in-person at a location
- "hybrid": split between office and remote
- "remote": fully remote
- "unspecified": not stated

Extract requiredSkills vs. niceToHave distinctly. Do not invent skills.
minYears: integer number of years if stated, else null.
domains: short strings like "fintech", "healthcare", "b2b saas".

Return ONLY valid JSON matching the provided schema.`;

export function buildJdExtractUserPrompt(rawText: string) {
  return `JOB DESCRIPTION
---
${rawText.slice(0, 20000)}
---
Extract the structured fields.`;
}
