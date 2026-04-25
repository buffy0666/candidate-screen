export const CANONICAL_FIELDS = [
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "location",
  "linkedin_url",
  "current_title",
  "years_experience",
  "desired_salary",
  "notes",
  "resume_file_path",
  "resume_url",
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

const ALIASES: Record<CanonicalField, string[]> = {
  first_name: ["first name", "firstname", "given name"],
  last_name: ["last name", "lastname", "surname", "family name"],
  full_name: ["name", "candidate", "candidate name", "full name"],
  email: ["email", "e-mail", "email address"],
  phone: ["phone", "phone number", "mobile", "cell"],
  location: ["location", "city", "city/state", "address", "region"],
  linkedin_url: ["linkedin", "linkedin url", "li url", "linkedin profile"],
  current_title: ["current title", "title", "role", "position", "current role"],
  years_experience: [
    "years experience",
    "years of experience",
    "yoe",
    "experience",
    "years",
  ],
  desired_salary: ["desired salary", "target salary", "comp", "compensation"],
  notes: ["notes", "comments", "memo"],
  resume_file_path: ["resume path", "resume file", "resume file path", "cv path"],
  resume_url: ["resume url", "cv url", "resume link", "profile url"],
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function autoMapHeaders(headers: string[]): Record<string, CanonicalField> {
  const out: Record<string, CanonicalField> = {};
  for (const h of headers) {
    const n = norm(h);
    const match = CANONICAL_FIELDS.find((f) =>
      [f, ...ALIASES[f]].some((a) => norm(a) === n),
    );
    if (match) out[h] = match;
  }
  return out;
}
