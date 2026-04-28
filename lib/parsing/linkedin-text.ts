// LinkedIn TXT capture parser.
//
// Users can copy a full LinkedIn profile page as text and upload it. That dump
// mixes useful candidate data with browser/page chrome. This module:
//   1. detects LinkedIn-style TXT,
//   2. strips obvious chrome (nav, sales/talent/marketing solutions, footer
//      legal, messaging overlays, repeated language list, copyright line, …),
//   3. splits the remaining text into known profile sections,
//   4. parses Experience into structured entries (dates / title / company /
//      description),
//   5. returns a structured payload alongside a cleaned, AI-friendly view.
//
// Parsing is deterministic and best-effort. It does not try to fully normalise
// every LinkedIn variation — sections we can't confidently identify are left
// in the raw text so nothing is lost.

export type ExperienceItem = {
  dates?: string;
  title?: string;
  company?: string;
  location?: string;
  description?: string;
};

export type LinkedInProfile = {
  name?: string;
  // Confidence the parser assigns to `name`. "high" means the name was
  // pulled from a clearly structured header block; "low" means we made a
  // weak guess and downstream code should leave the canonical name blank.
  nameConfidence?: "high" | "medium" | "low";
  headline?: string;
  location?: string;
  about?: string;
  experience?: string;
  experienceItems?: ExperienceItem[];
  education?: string;
  skills?: string;
  certifications?: string;
  languages?: string;
  volunteering?: string;
  honors?: string;
  publications?: string;
  projects?: string;
  recommendations?: string;
  interests?: string;
  courses?: string;
  featured?: string;
  posts?: string;
  comments?: string;
};

export type LinkedInParseResult = {
  isLinkedIn: boolean;
  detectionScore: number;
  profile: LinkedInProfile;
  cleanedText: string;
  warnings: string[];
};

type SectionKey =
  | Exclude<keyof LinkedInProfile, "experienceItems">
  | "activity"; // activity is split into posts/comments after capture

const SECTION_HEADERS: Array<{ key: SectionKey; pattern: RegExp }> = [
  { key: "about", pattern: /^about$/i },
  { key: "featured", pattern: /^featured$/i },
  { key: "activity", pattern: /^activity$/i },
  { key: "experience", pattern: /^experience$/i },
  { key: "education", pattern: /^education$/i },
  {
    key: "certifications",
    pattern:
      /^(licenses\s*&\s*certifications|licenses\s+and\s+certifications|certifications|licenses|accreditations|credentials)(\s*[·•|]\s*\d+)?$/i,
  },
  {
    key: "volunteering",
    pattern: /^(volunteer\s+experience|volunteering|volunteer)$/i,
  },
  { key: "skills", pattern: /^(skills|top\s+skills)$/i },
  { key: "languages", pattern: /^languages$/i },
  {
    key: "honors",
    pattern: /^(honors\s*&\s*awards|honors\s+and\s+awards|awards)$/i,
  },
  { key: "publications", pattern: /^publications$/i },
  { key: "projects", pattern: /^projects$/i },
  {
    key: "recommendations",
    pattern: /^recommendations(\s+received|\s+given)?$/i,
  },
  { key: "interests", pattern: /^interests$/i },
  { key: "courses", pattern: /^courses$/i },
];

// Lines whose entire content (case-insensitive, trimmed) equals one of these
// are dropped on sight. This list is for chrome that should NEVER appear in
// real candidate content. Things that *might* be candidate content (e.g.
// "About" as a section header, language names like "English") stay out and
// are handled by the footer cutoff or section parser instead.
const NAV_JUNK = new Set<string>([
  // page nav
  "skip to search",
  "skip to main content",
  "skip to content",
  "keyboard shortcuts",
  "close jump menu",
  "jump menu",
  "home",
  "my network",
  "jobs",
  "messaging",
  "notifications",
  "me",
  "for business",
  "try premium",
  "premium",
  "work",
  "learning",
  "talent",
  "search",
  "more",
  "connect",
  "message",
  "follow",
  "following",
  "pending",
  "contact info",
  "open to",
  "open to work",

  // expand/collapse + show controls
  "show all",
  "show less",
  "show more",
  "see less",
  "see more",
  "view profile",
  "view summary",
  "view activity",
  "view recent activity",
  "edit profile",
  "profile photo",
  "background photo",
  "background image",
  "help",
  "settings",
  "language",
  "ad",
  "ads",
  "loading",
  "loading…",
  "report this profile",
  "report",
  "save",
  "saved",
  "share profile",
  "share",
  "send profile",
  "send profile in a message",
  "block or report",
  "block",
  "remove connection",
  "about this profile",
  "report / block",
  "documents",
  "newsletter",
  "newsletters",
  "videos",
  "images",
  "all activity",

  // Recommendation / suggested-people sidebars. These are entire MODULES
  // that we drop wholesale via SUGGESTED_MODULE_HEADERS below; the entries
  // here cover stray header lines that survive the module strip.
  "people you may know",
  "people also viewed",
  "people also followed",
  "you might know",
  "suggested for you",
  "suggested",
  "promoted",
  "sponsored",
  "advertisement",
  "ad ·",
  "ad ·",
  "follow these companies",
  "follow companies",
  "explore",
  "view all",
  "see all",

  // LinkedIn product/footer chrome — these phrases never appear in real
  // candidate profile content, so dropping them on sight is safe.
  "linkedin",
  "linkedin corporation",
  "linkedin sales navigator",
  "sales navigator",
  "sales nav",
  "linkedin recruiter",
  "recruiter",
  "recruiter lite",
  "linkedin learning",
  "linkedin business",
  "linkedin talent solutions",
  "talent solutions",
  "talent insights",
  "marketing solutions",
  "sales solutions",
  "linkedin marketing solutions",
  "linkedin sales solutions",
  "community guidelines",
  "privacy & terms",
  "privacy and terms",
  "privacy policy",
  "cookie policy",
  "cookie settings",
  "user agreement",
  "ad choices",
  "advertising",
  "business services",
  "small business",
  "safety center",
  "accessibility",
  "help center",
  "get the linkedin app",
  "get the app",
  "guest controls",
  "manage preferences",
  "account preferences",
  "sign in",
  "join now",
  "sign in to view",
  "join to view",

  // messaging overlay
  "compose message",
  "compose",
  "new message",
  "new conversation",
  "search messages",
  "open messenger",
  "active conversations",
  "type a message…",
  "type a message",
  "press enter to send",
  "press shift + enter to add a new line",
  "select messages",
  "filter conversations by",
  "all messages",
  "unread",
  "important",
  "minimize message",
  "maximize message",
  "close message",
  "close messenger",
  "minimize messaging",
  "active now",
  "now active",

  // misc dividers
  "·",
  "•",
  "—",
  "…",
  "...",
]);

const JUNK_PATTERNS: RegExp[] = [
  /^[\s•·…\-—|>›«»]+$/,
  /^…?\s*see\s+more$/i,
  /^…?\s*see\s+less$/i,
  /^show\s+\d+\s+more/i,
  /^\s*back to top\s*$/i,
  /^status is (reachable|online|offline|away)$/i,
  /^\d+(?:,\d+)?\+?\s+(followers|connections|mutual connections|impressions)$/i,
  /^reactions?$/i,
  /^repost(s)?$/i,
  /^send in a message$/i,
  /^copy link to post$/i,
  /^copy link$/i,
  /^embed this post$/i,
  /^report (this )?post$/i,
  /^new connection$/i,
  /^visit profile$/i,
  /^see profile$/i,
  /^accept$/i,
  /^ignore$/i,
  /^cancel$/i,
  /^remove$/i,
  /^promoted$/i,

  // copyright / corporation lines
  /^©\s*\d{4}\b/i,
  /^linkedin corporation\s*©?\s*\d{0,4}$/i,
  /^©?\s*\d{4}\s+linkedin( corporation)?$/i,

  // messaging overlay counters
  /^\d+\s+unread(\s+messages?)?$/i,
  /^\d+\s+new\s+(message|notification)s?$/i,

  // gating prompts
  /^view\s+.+\s+full\s+profile$/i,
  /^to view .+ profile/i,
  /^sign in to view\b/i,
  /^join to view\b/i,
];

const LINKEDIN_DETECT_HINTS: RegExp[] = [
  /linkedin\.com/i,
  /\bcontact info\b/i,
  /\b\d+(?:,\d+)?\+?\s+(followers|connections)\b/i,
  /\bopen to work\b/i,
  /\blicenses?\s*&\s*certifications\b/i,
  /\bvolunteer experience\b/i,
];

// Footer markers used to detect a footer cluster and slice everything from it
// onwards. We deliberately KEEP these out of NAV_JUNK because some of them
// (e.g. "About") are legitimate section headers and other (e.g. "Careers")
// could appear inside content. The cutoff requires a dense cluster (≥3 hits
// inside an 8-line window) before slicing, so single occurrences in real
// content are preserved.
const FOOTER_MARKERS = new Set<string>([
  "about",
  "accessibility",
  "help center",
  "privacy & terms",
  "privacy and terms",
  "privacy policy",
  "cookie policy",
  "cookie settings",
  "user agreement",
  "ad choices",
  "advertising",
  "business services",
  "talent solutions",
  "marketing solutions",
  "sales solutions",
  "talent insights",
  "small business",
  "safety center",
  "community guidelines",
  "careers",
  "get the linkedin app",
  "get the app",
  "linkedin corporation",
  "manage preferences",
  "account preferences",
  "guest controls",
]);

// LinkedIn footer language list. When a long contiguous run of these names
// appears at the tail of the document it's the language switcher, not the
// candidate's languages section (which by the time we read it is already
// captured as profile.languages).
const FOOTER_LANGUAGES = new Set<string>([
  "arabic",
  "chinese (simplified)",
  "chinese (traditional)",
  "czech",
  "danish",
  "dutch",
  "english",
  "french",
  "german",
  "greek",
  "hindi",
  "indonesian",
  "italian",
  "japanese",
  "korean",
  "malay",
  "norwegian",
  "polish",
  "portuguese",
  "romanian",
  "russian",
  "spanish",
  "swedish",
  "tagalog",
  "thai",
  "turkish",
  "ukrainian",
  "vietnamese",
]);

// Date range patterns for experience entries. Matches lines like:
//   "Jan 2019 - Present"
//   "January 2019 - January 2024"
//   "2019 - 2024"
//   "Jan 2019 - Present · 6 yrs"
//   "Dec 2018 – Mar 2020"
const DATE_LINE_RE =
  /^\s*((?:[A-Za-z]{3,9}\.?\s+)?\d{4}|present|current)\s*[–—-]\s*((?:[A-Za-z]{3,9}\.?\s+)?\d{4}|present|current)\b/i;

// ---------- public API ----------

export function detectLinkedInText(args: {
  text: string;
  filename?: string;
}): { isLinkedIn: boolean; score: number } {
  const filenameHit = (args.filename ?? "").toLowerCase().includes("linkedin")
    ? 1
    : 0;
  let score = filenameHit;
  for (const re of LINKEDIN_DETECT_HINTS) if (re.test(args.text)) score += 1;

  const lines = args.text.split(/\r?\n/);
  let sectionHits = 0;
  for (const ln of lines) {
    const t = ln.trim();
    if (!t) continue;
    for (const h of SECTION_HEADERS) {
      if (h.pattern.test(t)) {
        sectionHits += 1;
        break;
      }
    }
    if (sectionHits >= 3) break;
  }
  if (sectionHits >= 2) score += 2;
  else if (sectionHits === 1) score += 1;

  return { isLinkedIn: score >= 3, score };
}

export function parseLinkedInText(args: {
  text: string;
  filename?: string;
}): LinkedInParseResult {
  const { isLinkedIn, score } = detectLinkedInText(args);

  const lines = normaliseAndClean(args.text);
  const { headerLines, sections } = splitSections(lines);
  const profile: LinkedInProfile = {};

  // header block (name / headline / location)
  const head = pickHeaderFields(headerLines);
  if (head.name) {
    profile.name = head.name;
    profile.nameConfidence = head.nameConfidence;
  }
  if (head.headline) profile.headline = head.headline;
  if (head.location) profile.location = head.location;

  // known sections
  for (const [key, body] of sections.entries()) {
    if (key === "activity") continue;
    const trimmed = body.trim();
    if (trimmed) (profile as Record<string, string>)[key] = trimmed;
  }

  // experience → structured items
  if (profile.experience) {
    const items = parseExperienceItems(profile.experience);
    if (items.length) profile.experienceItems = items;
  }

  // certifications spillover. LinkedIn TXT exports occasionally drop the
  // "Licenses & certifications" header (or wrap it with extra text we don't
  // match), in which case cert blocks land under Education. Move them out
  // when we can identify them by content (CEDS / RCA / PMP / ACEDS / CIPP /
  // "Certified" / "Issued" / "License" / accreditation tokens).
  if (profile.education) {
    const split = partitionEducationAndCerts(profile.education);
    if (split.certifications) {
      profile.education = split.education || undefined;
      profile.certifications = profile.certifications
        ? `${profile.certifications}\n\n${split.certifications}`
        : split.certifications;
    }
  }

  // activity → posts / comments
  const activity = sections.get("activity");
  if (activity && activity.trim()) {
    const split = splitActivity(activity);
    if (split.posts) profile.posts = split.posts;
    if (split.comments) profile.comments = split.comments;
  }

  const cleanedText = reconstructCleanedText(profile, lines.join("\n"));

  const warnings: string[] = [];
  if (isLinkedIn && !profile.experience && !profile.about) {
    warnings.push(
      "LinkedIn capture detected but no Experience/About section was found — extraction may be partial.",
    );
  }

  return {
    isLinkedIn,
    detectionScore: score,
    profile,
    cleanedText,
    warnings,
  };
}

// Build a scoring-prioritised text view: core profile sections first, with
// posts/comments appended at the end and clearly labelled as social context.
// Used by the scoring orchestrator so engagement noise can't dominate.
export function buildScoringText(profile: LinkedInProfile): string {
  const parts: string[] = [];
  if (profile.headline) parts.push(`Headline: ${profile.headline}`);
  if (profile.location) parts.push(`Location: ${profile.location}`);
  if (profile.about) parts.push(`\nAbout:\n${profile.about}`);
  if (profile.experienceItems?.length) {
    parts.push(`\nExperience:\n${formatExperienceItems(profile.experienceItems)}`);
  } else if (profile.experience) {
    parts.push(`\nExperience:\n${profile.experience}`);
  }
  const core: Array<[string, keyof LinkedInProfile]> = [
    ["Education", "education"],
    ["Skills", "skills"],
    ["Licenses & certifications", "certifications"],
    ["Languages", "languages"],
    ["Volunteering", "volunteering"],
    ["Honors & awards", "honors"],
    ["Publications", "publications"],
    ["Projects", "projects"],
    ["Courses", "courses"],
  ];
  for (const [label, key] of core) {
    const v = profile[key];
    if (typeof v === "string" && v) parts.push(`\n${label}:\n${v}`);
  }
  const POSTS_CAP = 2000;
  const COMMENTS_CAP = 1000;
  if (profile.posts) {
    parts.push(
      `\n[Social context — LinkedIn posts. Lower confidence; do NOT use as primary qualification evidence.]\n${profile.posts.slice(0, POSTS_CAP)}`,
    );
  }
  if (profile.comments) {
    parts.push(
      `\n[Social context — LinkedIn comments. Lower confidence; do NOT use as primary qualification evidence.]\n${profile.comments.slice(0, COMMENTS_CAP)}`,
    );
  }
  return parts.join("\n").trim();
}

// ---------- cleanup ----------

function normaliseAndClean(input: string): string[] {
  // Step 1 — normalise whitespace; KEEP raw lines (no junk filtering yet) so
  // the footer cutoff can see chrome clusters intact.
  const initial = input
    .replace(/\r\n/g, "\n")
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim());

  // Step 2 — locate footer cutoff and slice. Two signals:
  //  (a) cluster of FOOTER_MARKERS (≥3 hits in 8 lines), or
  //  (b) trailing language-switcher list (≥4 known languages in 10 lines).
  const cutoff = detectFooterCutoff(initial);
  const trimmedFooter = cutoff != null ? initial.slice(0, cutoff) : initial;

  // Step 2.5 — drop entire suggested-people / promoted modules. LinkedIn
  // dumps "People you may know" and similar sidebars as blocks of name +
  // headline lines that aren't real candidate content. We strip from each
  // module header up to the next known section boundary or a hard ceiling
  // (whichever comes first) so the run-on profile/connections noise can't
  // pollute name detection or section parsing downstream.
  const trimmed = stripSuggestedModules(trimmedFooter);

  // Step 3 — per-line junk drop + adjacent-duplicate collapse. We deliberately
  // do NOT do global de-duplication: a recurring company line like "ABC
  // Legal Services · Full-time" appears legitimately in multiple Experience
  // entries, and dropping all but the first would misalign the entry parser.
  const out: string[] = [];
  let prev = "";
  for (const line of trimmed) {
    if (!line) {
      if (prev !== "") out.push("");
      prev = "";
      continue;
    }
    const lower = line.toLowerCase();
    if (NAV_JUNK.has(lower)) continue;
    if (JUNK_PATTERNS.some((re) => re.test(line))) continue;
    if (line === prev) continue;
    out.push(line);
    prev = line;
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

// LinkedIn UI modules that should be dropped wholesale. Header text is
// matched case-insensitively against a trimmed line.
const SUGGESTED_MODULE_HEADERS: RegExp[] = [
  /^people you may know\b/i,
  /^people also viewed\b/i,
  /^people also followed\b/i,
  /^suggested for you\b/i,
  /^suggested$/i,
  /^you might know\b/i,
  /^others (named|viewed)\b/i,
  /^more profiles for you\b/i,
  /^promoted\b/i,
  /^promoted by\b/i,
  /^sponsored$/i,
  /^advertisement$/i,
  /^ad ·\b/i,
  /^ads you may be interested in\b/i,
  /^you might like\b/i,
  /^trending\b/i,
  /^companies to follow\b/i,
  /^pages you may like\b/i,
];

// Lines we treat as the END of a stripped module — the next legitimate
// section header. We piggyback on the known section list so we never eat
// real candidate sections, plus a "Contact info" terminator.
function isModuleTerminator(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  for (const h of SECTION_HEADERS) {
    if (h.pattern.test(t)) return true;
  }
  if (/^contact info$/i.test(t)) return true;
  return false;
}

const SUGGESTED_MODULE_MAX_LINES = 50;

function stripSuggestedModules(lines: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line && SUGGESTED_MODULE_HEADERS.some((re) => re.test(line))) {
      const ceiling = Math.min(i + SUGGESTED_MODULE_MAX_LINES, lines.length);
      let j = i + 1;
      while (j < ceiling) {
        if (isModuleTerminator(lines[j])) break;
        j++;
      }
      i = j;
      continue;
    }
    out.push(line);
    i++;
  }
  return out;
}

function detectFooterCutoff(lines: string[]): number | null {
  // (a) cluster of footer markers
  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i].toLowerCase();
    if (!FOOTER_MARKERS.has(lower)) continue;
    let hits = 0;
    for (let j = i; j < Math.min(i + 8, lines.length); j++) {
      const l = lines[j].toLowerCase();
      if (
        FOOTER_MARKERS.has(l) ||
        /^©\s*\d{4}/.test(l) ||
        /^\d{4}\s+linkedin/i.test(l) ||
        /^linkedin corporation/i.test(l)
      ) {
        hits += 1;
      }
    }
    if (hits >= 3) return i;
  }
  // (b) trailing language switcher
  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i].toLowerCase();
    if (!FOOTER_LANGUAGES.has(lower)) continue;
    let hits = 0;
    for (let j = i; j < Math.min(i + 12, lines.length); j++) {
      const l = lines[j].toLowerCase();
      if (FOOTER_LANGUAGES.has(l)) hits += 1;
    }
    if (hits >= 4) return i;
  }
  return null;
}

// ---------- section split ----------

function splitSections(lines: string[]): {
  headerLines: string[];
  sections: Map<SectionKey, string>;
} {
  const sections = new Map<SectionKey, string>();
  const headerLines: string[] = [];
  let current: SectionKey | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (!current) return;
    const existing = sections.get(current) ?? "";
    const next = buffer.join("\n").trim();
    sections.set(current, existing ? `${existing}\n${next}` : next);
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const matched = trimmed
      ? SECTION_HEADERS.find((h) => h.pattern.test(trimmed))
      : null;
    if (matched) {
      flush();
      current = matched.key;
      continue;
    }
    if (current === null) {
      headerLines.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return { headerLines, sections };
}

// ---------- header (name / headline / location) ----------

function pickHeaderFields(lines: string[]): {
  name?: string;
  nameConfidence?: "high" | "medium" | "low";
  headline?: string;
  location?: string;
} {
  const candidates = lines
    .map((l) => stripHeaderSuffixes(l.trim()))
    .filter(Boolean)
    .slice(0, 30);
  let name: string | undefined;
  let nameConfidence: "high" | "medium" | "low" | undefined;
  let headline: string | undefined;
  let location: string | undefined;

  // High-confidence pass: the very first plausible name in the header
  // block — this is the LinkedIn page title slot. Section-label hits
  // (Top Skills / Experience / About / etc.) are rejected entirely.
  for (let i = 0; i < candidates.length; i++) {
    const ln = candidates[i];
    if (isProfileSectionLabel(ln)) continue;
    if (!looksLikeName(ln)) continue;
    name = ln;
    nameConfidence = i <= 2 ? "high" : "medium";
    const next1 = candidates[i + 1];
    const next2 = candidates[i + 2];
    const next3 = candidates[i + 3];
    if (
      next1 &&
      !looksLikeLocation(next1) &&
      !looksLikeName(next1) &&
      !isProfileSectionLabel(next1)
    ) {
      headline = next1;
    }
    for (const c of [next1, next2, next3]) {
      if (c && looksLikeLocation(c)) {
        location = c;
        break;
      }
    }
    break;
  }
  if (!location) {
    const found = candidates.find(looksLikeLocation);
    if (found) location = found;
  }
  return { name, nameConfidence, headline, location };
}

// Lines that match a known profile section label. We reject these as name
// candidates outright — getting "Top Skills" or "Experience" into the name
// field has been a recurring bug.
const PROFILE_SECTION_LABEL_RE = new RegExp(
  "^(?:" +
    [
      "top skills",
      "skills",
      "experience",
      "work experience",
      "professional experience",
      "education",
      "certifications",
      "licenses\\s*&\\s*certifications",
      "licenses and certifications",
      "licenses",
      "credentials",
      "accreditations",
      "about",
      "summary",
      "objective",
      "profile",
      "contact",
      "contact info",
      "contact information",
      "recommendations",
      "people you may know",
      "people also viewed",
      "people also followed",
      "interests",
      "projects",
      "courses",
      "honors",
      "honors\\s*&\\s*awards",
      "awards",
      "publications",
      "volunteering",
      "volunteer experience",
      "languages",
      "featured",
      "activity",
      "posts",
      "comments",
      "newsletters",
      "documents",
      "open to",
      "open to work",
      "see contact info",
      "show all",
      "show more",
      "show less",
    ].join("|") +
    ")$",
  "i",
);

function isProfileSectionLabel(s: string): boolean {
  if (!s) return false;
  return PROFILE_SECTION_LABEL_RE.test(s.trim());
}

function stripHeaderSuffixes(s: string): string {
  return s
    .replace(/\s*[·•|]\s*contact info\s*$/i, "")
    .replace(/\s*[·•|]\s*\d+(?:,\d+)?\+?\s+(?:followers|connections)\s*$/i, "")
    .trim();
}

function looksLikeName(s: string): boolean {
  if (!s) return false;
  if (s.length < 3 || s.length > 80) return false;
  if (/[@\d]/.test(s)) return false;
  // ALL CAPS strings are typically section headers ("EXPERIENCE", "TOP SKILLS")
  // rather than names (real names like "JANE DOE" still occur but are rare
  // enough that rejecting them here is the right tradeoff to stop section
  // headers leaking through). Allow it when it's clearly two words and short.
  const upperRatio =
    s.replace(/[^A-Za-z]/g, "").length === 0
      ? 0
      : (s.match(/[A-Z]/g)?.length ?? 0) /
        s.replace(/[^A-Za-z]/g, "").length;
  if (upperRatio > 0.85 && s.length > 14) return false;
  if (isProfileSectionLabel(s)) return false;
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 5) return false;
  // Reject if any word is a known section-label token on its own.
  const SECTION_TOKENS = new Set([
    "top",
    "skills",
    "experience",
    "education",
    "certifications",
    "licenses",
    "about",
    "summary",
    "contact",
    "recommendations",
    "interests",
    "projects",
    "courses",
    "honors",
    "publications",
    "volunteering",
    "languages",
    "featured",
    "activity",
    "posts",
    "comments",
    "open",
    "people",
    "promoted",
    "sponsored",
    "advertisement",
    "suggested",
    "trending",
  ]);
  let sectionTokenHits = 0;
  for (const w of words) {
    if (SECTION_TOKENS.has(w.toLowerCase())) sectionTokenHits++;
  }
  // "John Smith" → 0; "Top Skills" → 2 (rejected).
  if (sectionTokenHits >= Math.ceil(words.length / 2)) return false;
  const capWords = words.filter((w) => /^[A-Z][\p{L}'’.\-]+/u.test(w));
  if (capWords.length < Math.max(2, words.length - 1)) return false;
  return true;
}

function looksLikeLocation(s: string): boolean {
  if (!s) return false;
  if (s.length > 100) return false;
  if (/area$/i.test(s) && /\b(greater|metropolitan|metro|bay|region)\b/i.test(s)) {
    return true;
  }
  if (s.split(",").length >= 2 && s.length < 80) return true;
  return false;
}

// ---------- experience parser ----------

export function parseExperienceItems(body: string): ExperienceItem[] {
  const lines = body
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const dateIdx: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (DATE_LINE_RE.test(lines[i])) dateIdx.push(i);
  }
  if (!dateIdx.length) return [];

  const items: ExperienceItem[] = [];
  for (let k = 0; k < dateIdx.length; k++) {
    const di = dateIdx[k];
    const prevDi = k > 0 ? dateIdx[k - 1] : -1;
    const nextDi = dateIdx[k + 1] ?? lines.length;

    const item: ExperienceItem = {};

    // dates: drop "· N yrs" duration suffix
    item.dates = stripDotSuffix(lines[di]);

    // company at di-1 (drop "· Full-time" / "· Part-time" / "· Contract")
    if (di - 1 > prevDi) {
      const ln = lines[di - 1];
      if (ln && !DATE_LINE_RE.test(ln)) {
        item.company = stripDotSuffix(ln);
      }
    }
    // title at di-2
    if (di - 2 > prevDi) {
      const ln = lines[di - 2];
      if (ln && !DATE_LINE_RE.test(ln)) {
        item.title = ln;
      }
    }

    // description: di+1 .. (nextDi-3) [next entry occupies title/company/dates]
    let descStart = di + 1;
    let descEnd =
      nextDi === lines.length ? lines.length - 1 : nextDi - 3;
    if (descStart <= descEnd && looksLikeJobLocation(lines[descStart])) {
      item.location = lines[descStart];
      descStart += 1;
    }
    if (descEnd >= descStart) {
      const desc = lines.slice(descStart, descEnd + 1).join("\n").trim();
      if (desc) item.description = desc;
    }

    items.push(item);
  }

  return items;
}

function stripDotSuffix(s: string): string {
  // LinkedIn separates with " · " — drop the suffix that follows.
  const cut = s.split(/\s+·\s+/);
  return cut[0].trim();
}

function looksLikeJobLocation(s: string): boolean {
  if (!s) return false;
  if (s.length > 100) return false;
  if (/\b(remote|on[\- ]site|hybrid|onsite)\b/i.test(s)) return true;
  const commas = (s.match(/,/g) || []).length;
  if (commas >= 1 && commas <= 3 && s.length < 80) return true;
  return false;
}

export function formatExperienceItems(items: ExperienceItem[]): string {
  // Render each entry in dates → title → company → description order, blank
  // line between entries. Used by both the cleaned-text reconstruction and
  // the scoring text builder.
  return items
    .map((it) => {
      const out: string[] = [];
      if (it.dates) out.push(it.dates);
      if (it.title) out.push(it.title);
      if (it.company) out.push(it.company);
      if (it.location) out.push(it.location);
      if (it.description) out.push("\n" + it.description);
      return out.join("\n");
    })
    .join("\n\n");
}

// ---------- certifications spillover ----------

// Tokens that signal a certification/license/accreditation entry. Kept fairly
// inclusive but each token is reasonably specific — we don't trip on the word
// "license" appearing in arbitrary education content because plain "license"
// in an education block is uncommon.
const CERT_TOKENS: RegExp[] = [
  /\bceds\b/i,
  /\bce-?ds\b/i,
  /\baceds\b/i,
  /\brca\b/i,
  /\brelativity\s+(certified|expert|master|administrator|specialist)\b/i,
  /\bpmp\b/i,
  /\bcissp\b/i,
  /\bcism\b/i,
  /\bcomp\s*tia\b/i,
  /\bcipp(?:\s*\/\s*[a-z]+)?\b/i,
  /\bcipm\b/i,
  /\bcipt\b/i,
  /\baws\s+certified\b/i,
  /\bgcp\s+certified\b/i,
  /\bazure\s+certified\b/i,
  /\bgoogle\s+cloud\s+certified\b/i,
  /\bcertified\b/i,
  /\bcertification\b/i,
  /\baccreditation\b/i,
  /\baccredited\b/i,
  /\blicense(?:s|d)?\b/i,
  /\bcredential(?:s)?\b/i,
  /\bissued\s+(?:by\s+)?[A-Za-z0-9]/,
  /\bsix\s+sigma\b/i,
  /\bitil\b/i,
  /\bscrum\s+(master|certified)\b/i,
];

// Tokens that confirm an entry is education (degree / school markers) — used
// as a tie-breaker when both education and cert tokens coexist.
const EDU_TOKENS: RegExp[] = [
  /\bbachelor(?:'?s)?\b/i,
  /\bmaster(?:'?s)?\b/i,
  /\bdoctor(?:ate)?\b/i,
  /\bph\.?d\.?\b/i,
  /\bm\.?b\.?a\.?\b/i,
  /\bj\.?d\.?\b/i,
  /\bb\.?(?:a|s|sc|eng)\b\.?/i,
  /\bm\.?(?:a|s|sc|eng)\b\.?/i,
  /\buniversity\b/i,
  /\bcollege\b/i,
  /\binstitute\b/i,
  /\bschool\b/i,
];

function looksLikeCertLine(line: string): boolean {
  return CERT_TOKENS.some((re) => re.test(line));
}

function classifyBlock(block: string): "cert" | "education" {
  const certHits = CERT_TOKENS.reduce((n, re) => n + (re.test(block) ? 1 : 0), 0);
  const eduHits = EDU_TOKENS.reduce((n, re) => n + (re.test(block) ? 1 : 0), 0);
  // If both signals are present, prefer education unless the cert signal is
  // strong (e.g. an explicit acronym like CEDS / PMP / RCA).
  if (eduHits > 0 && certHits === 0) return "education";
  if (certHits > 0 && eduHits === 0) return "cert";
  if (certHits > eduHits) return "cert";
  return "education";
}

export function partitionEducationAndCerts(eduBody: string): {
  education: string;
  certifications: string;
} {
  // First try: blank-line separated blocks.
  const blocks = eduBody
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length > 1) {
    const eduParts: string[] = [];
    const certParts: string[] = [];
    for (const b of blocks) {
      if (classifyBlock(b) === "cert") certParts.push(b);
      else eduParts.push(b);
    }
    return {
      education: eduParts.join("\n\n").trim(),
      certifications: certParts.join("\n\n").trim(),
    };
  }

  // Second try: single block. If it contains cert tokens, walk line-by-line
  // and lift cert anchor lines (plus the line above as the cert title) into
  // a separate bucket. Conservative: if no cert anchors, leave education
  // untouched.
  if (!CERT_TOKENS.some((re) => re.test(eduBody))) {
    return { education: eduBody, certifications: "" };
  }

  const lines = eduBody.split("\n");
  const moved = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (!looksLikeCertLine(lines[i])) continue;
    // The cert title is usually the previous non-empty line; the issuing body
    // and "Issued <date>" tend to be the next 1-2 lines.
    if (i > 0 && lines[i - 1].trim()) moved.add(i - 1);
    moved.add(i);
    if (i + 1 < lines.length && lines[i + 1].trim() && !DATE_LINE_RE.test(lines[i + 1])) {
      moved.add(i + 1);
    }
  }
  if (!moved.size) return { education: eduBody, certifications: "" };

  const certLines: string[] = [];
  const eduLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (moved.has(i)) certLines.push(lines[i]);
    else eduLines.push(lines[i]);
  }
  return {
    education: eduLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    certifications: certLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

// ---------- activity ----------

function splitActivity(activity: string): {
  posts: string;
  comments: string;
} {
  const lines = activity.split(/\n/);
  const posts: string[] = [];
  const comments: string[] = [];
  let bucket: "post" | "comment" | "other" = "other";
  let buffer: string[] = [];

  const flush = () => {
    if (!buffer.length) return;
    const seg = buffer.join("\n").trim();
    buffer = [];
    if (!seg) return;
    if (bucket === "post") posts.push(seg);
    else if (bucket === "comment") comments.push(seg);
  };

  for (const ln of lines) {
    if (
      /(posted this|reposted this|reposted by|shared this|liked this|loved this|celebrates? this|reacted to this)/i.test(
        ln,
      )
    ) {
      flush();
      bucket = "post";
      buffer.push(ln);
    } else if (
      /(commented on this|replied to (a|this) (comment|post))/i.test(ln)
    ) {
      flush();
      bucket = "comment";
      buffer.push(ln);
    } else if (/^posts$/i.test(ln.trim())) {
      flush();
      bucket = "post";
    } else if (/^comments$/i.test(ln.trim())) {
      flush();
      bucket = "comment";
    } else {
      buffer.push(ln);
    }
  }
  flush();

  return {
    posts: posts.join("\n\n"),
    comments: comments.join("\n\n"),
  };
}

// ---------- cleaned reconstruction ----------

function reconstructCleanedText(
  profile: LinkedInProfile,
  fallback: string,
): string {
  const parts: string[] = [];
  if (profile.name) parts.push(profile.name);
  if (profile.headline) parts.push(profile.headline);
  if (profile.location) parts.push(profile.location);
  if (profile.about) parts.push(`\nAbout:\n${profile.about}`);
  if (profile.experienceItems?.length) {
    parts.push(`\nExperience:\n${formatExperienceItems(profile.experienceItems)}`);
  } else if (profile.experience) {
    parts.push(`\nExperience:\n${profile.experience}`);
  }
  const sectionOrder: Array<[string, keyof LinkedInProfile]> = [
    ["Education", "education"],
    ["Skills", "skills"],
    ["Licenses & certifications", "certifications"],
    ["Languages", "languages"],
    ["Volunteering", "volunteering"],
    ["Honors & awards", "honors"],
    ["Publications", "publications"],
    ["Projects", "projects"],
    ["Courses", "courses"],
    ["Recommendations", "recommendations"],
    ["Interests", "interests"],
    ["Featured", "featured"],
  ];
  for (const [label, key] of sectionOrder) {
    const v = profile[key];
    if (typeof v === "string" && v) parts.push(`\n${label}:\n${v}`);
  }
  if (profile.posts)
    parts.push(`\nActivity — posts (lower-confidence):\n${profile.posts}`);
  if (profile.comments)
    parts.push(
      `\nActivity — comments (lower-confidence):\n${profile.comments}`,
    );

  const reconstructed = parts.join("\n").trim();
  return reconstructed.length > 200 ? reconstructed : fallback.trim();
}
