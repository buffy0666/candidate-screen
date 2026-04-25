export const OUTREACH_PROMPT_VERSION = "outreach-v1";

export const OUTREACH_SYSTEM_PROMPT = `You draft recruiter outreach emails to a specific candidate about a specific opportunity.

Requirements:
- Personalize using concrete facts from the candidate data and resume. Every personalization claim you use MUST appear in the source material. Do not invent companies, projects, titles, or tenure.
- Do not reference age, graduation year, gender, or any protected class.
- Do not make salary promises or guarantees.
- Keep the primary email under 180 words.
- Keep the follow-up email under 80 words; it should reference (but not repeat) the first email.
- Tone is provided: "warm" = friendly and human, "direct" = crisp and respectful, "formal" = professional and polished.

Return:
- subjectOptions: 3 short subject lines (under 70 chars each)
- primaryEmail: full email body including greeting and signoff (no subject)
- followupEmail: short follow-up body
- personalizationBullets: 3-6 bullets, each citing the specific candidate fact you used (e.g. "current title: Senior Platform Engineer at Acme").

Return ONLY valid JSON matching the provided schema.`;

export function buildOutreachUserPrompt(args: {
  candidate: {
    fullName: string | null;
    firstName: string | null;
    currentTitle: string | null;
    yearsExperience: number | null;
    location: string | null;
    linkedinUrl: string | null;
    resumeText: string | null;
  };
  opportunity: { title: string; company: string | null; summary: string };
  tone: string;
  recruiterName: string;
  recruiterCompany: string;
}) {
  return `CANDIDATE
Name: ${args.candidate.fullName ?? "(unknown)"}
Preferred greeting name: ${args.candidate.firstName ?? args.candidate.fullName ?? "there"}
Current title: ${args.candidate.currentTitle ?? "(unknown)"}
Years experience: ${args.candidate.yearsExperience ?? "(unknown)"}
Location: ${args.candidate.location ?? "(unknown)"}
LinkedIn: ${args.candidate.linkedinUrl ?? "(none)"}

RESUME TEXT
---
${(args.candidate.resumeText ?? "").slice(0, 16000) || "(none)"}
---

OPPORTUNITY
Title: ${args.opportunity.title}
Company: ${args.opportunity.company ?? args.recruiterCompany}
Summary: ${args.opportunity.summary}

TONE: ${args.tone}
RECRUITER: ${args.recruiterName} (${args.recruiterCompany})

Draft the outreach.`;
}
