// LinkedIn TXT capture parser.
//
// Users can copy a full LinkedIn profile page as text and upload it. That dump
// mixes useful candidate data with browser/page chrome. This module:
//   1. detects LinkedIn-style TXT,
//   2. strips obvious chrome,
//   3. splits the remaining text into known profile sections,
//   4. returns a structured payload alongside a cleaned, AI-friendly version.
//
// Parsing is deterministic and best-effort. It does not try to fully normalise
// every LinkedIn variation — sections we can't confidently identify are left in
// the raw text so nothing is lost.

export type LinkedInProfile = {
  name?: string;
  headline?: string;
  location?: string;
  about?: string;
  experience?: string;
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
  | keyof LinkedInProfile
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
      /^(licenses\s*&\s*certifications|licenses\s+and\s+certifications|certifications|licenses)$/i,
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
  { key: "recommendations", pattern: /^recommendations(\s+received|\s+given)?$/i },
  { key: "interests", pattern: /^interests$/i },
  { key: "courses", pattern: /^courses$/i },
];

// Lines whose entire content (case-insensitive, whitespace-trimmed) equals one
// of these is dropped. We keep this list intentionally narrow — too aggressive
// and we lose real signal.
const NAV_JUNK = new Set<string>([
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
];

const LINKEDIN_DETECT_HINTS: RegExp[] = [
  /linkedin\.com/i,
  /\bcontact info\b/i,
  /\b\d+(?:,\d+)?\+?\s+(followers|connections)\b/i,
  /\bopen to work\b/i,
  /\blicenses?\s*&\s*certifications\b/i,
  /\bvolunteer experience\b/i,
];

export function detectLinkedInText(args: {
  text: string;
  filename?: string;
}): { isLinkedIn: boolean; score: number } {
  const filenameHit = (args.filename ?? "").toLowerCase().includes("linkedin")
    ? 1
    : 0;
  let score = filenameHit;
  for (const re of LINKEDIN_DETECT_HINTS) if (re.test(args.text)) score += 1;

  // Section headers count: standalone lines matching known section names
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

  // Always normalise + clean — even for non-LinkedIn TXT it's a no-op-ish,
  // because the junk patterns are LinkedIn-specific.
  const lines = normaliseAndClean(args.text);

  const { headerLines, sections } = splitSections(lines);
  const profile: LinkedInProfile = {};

  // ---- header block (name / headline / location) ----
  const head = pickHeaderFields(headerLines);
  if (head.name) profile.name = head.name;
  if (head.headline) profile.headline = head.headline;
  if (head.location) profile.location = head.location;

  // ---- known sections ----
  for (const [key, body] of sections.entries()) {
    if (key === "activity") continue;
    const trimmed = body.trim();
    if (trimmed) (profile as Record<string, string>)[key] = trimmed;
  }

  // ---- activity → posts / comments ----
  const activity = sections.get("activity");
  if (activity && activity.trim()) {
    const split = splitActivity(activity);
    if (split.posts) profile.posts = split.posts;
    if (split.comments) profile.comments = split.comments;
  }

  // Build cleaned reconstruction for AI / preview.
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

// ---------- helpers ----------

function normaliseAndClean(input: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let prev = "";
  const lines = input
    .replace(/\r\n/g, "\n")
    .replace(/ /g, " ")
    .split("\n");

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (!line) {
      if (prev !== "") out.push("");
      prev = "";
      continue;
    }
    const lower = line.toLowerCase();
    if (NAV_JUNK.has(lower)) continue;
    if (JUNK_PATTERNS.some((re) => re.test(line))) continue;
    // Drop adjacent duplicate lines (LinkedIn often shows collapsed +
    // expanded twins of the same paragraph).
    if (line === prev) continue;
    // Drop lines we've already emitted within a short window — LinkedIn pages
    // repeat names / titles many times in chrome. We use a cheap "seen"
    // set keyed on the lowercased line; this is a slight over-trim but
    // generally fine for TXT captures used as resume context.
    const key = lower;
    if (seen.has(key) && line.length < 80) continue;
    seen.add(key);
    out.push(line);
    prev = line;
  }
  return out;
}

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

function pickHeaderFields(lines: string[]): {
  name?: string;
  headline?: string;
  location?: string;
} {
  const candidates = lines
    .map((l) => stripHeaderSuffixes(l.trim()))
    .filter(Boolean)
    .slice(0, 30);
  let name: string | undefined;
  let headline: string | undefined;
  let location: string | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const ln = candidates[i];
    if (!name && looksLikeName(ln)) {
      name = ln;
      const next1 = candidates[i + 1];
      const next2 = candidates[i + 2];
      const next3 = candidates[i + 3];
      if (next1 && !looksLikeLocation(next1) && !looksLikeName(next1)) {
        headline = next1;
      }
      // Location is usually 1-3 lines below the name.
      for (const c of [next1, next2, next3]) {
        if (c && looksLikeLocation(c)) {
          location = c;
          break;
        }
      }
      break;
    }
  }
  if (!location) {
    const found = candidates.find(looksLikeLocation);
    if (found) location = found;
  }
  return { name, headline, location };
}

// Strip trailing chrome like "· Contact info" / "| Contact info" / "•
// Connections" from header lines so location detection sees clean text.
function stripHeaderSuffixes(s: string): string {
  return s
    .replace(/\s*[·•|]\s*contact info\s*$/i, "")
    .replace(/\s*[·•|]\s*\d+(?:,\d+)?\+?\s+(?:followers|connections)\s*$/i, "")
    .trim();
}

function looksLikeName(s: string): boolean {
  if (!s) return false;
  if (s.length > 80) return false;
  if (/[@\d]/.test(s)) return false;
  // 2-5 words, mostly capitalised.
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 5) return false;
  const capWords = words.filter((w) => /^[A-Z][\p{L}'’.\-]+/u.test(w));
  return capWords.length >= Math.max(2, words.length - 1);
}

function looksLikeLocation(s: string): boolean {
  if (!s) return false;
  if (s.length > 100) return false;
  // Common formats: "City, State", "City, Country", "Greater <City> Area",
  // "Remote", "<City>, <State>, <Country>". Require at least one comma OR
  // an "Area" keyword.
  if (/area$/i.test(s) && /\b(greater|metropolitan|metro|bay|region)\b/i.test(s)) {
    return true;
  }
  if (s.split(",").length >= 2 && s.length < 80) return true;
  return false;
}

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
    if (/(posted this|reposted this|reposted by|shared this|liked this|loved this|celebrates? this|reacted to this)/i.test(ln)) {
      flush();
      bucket = "post";
      buffer.push(ln);
    } else if (/(commented on this|replied to (a|this) (comment|post))/i.test(ln)) {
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

function reconstructCleanedText(
  profile: LinkedInProfile,
  fallback: string,
): string {
  const parts: string[] = [];
  if (profile.name) parts.push(profile.name);
  if (profile.headline) parts.push(profile.headline);
  if (profile.location) parts.push(profile.location);
  const sectionOrder: Array<[string, keyof LinkedInProfile]> = [
    ["About", "about"],
    ["Experience", "experience"],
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
    if (v) parts.push(`\n${label}:\n${v}`);
  }
  if (profile.posts) parts.push(`\nActivity — posts (lower-confidence):\n${profile.posts}`);
  if (profile.comments)
    parts.push(`\nActivity — comments (lower-confidence):\n${profile.comments}`);

  const reconstructed = parts.join("\n").trim();
  // If our parser failed to find anything meaningful, fall back to the cleaned
  // raw text so we don't strand the AI with an empty payload.
  return reconstructed.length > 200 ? reconstructed : fallback.trim();
}

// Build a scoring-prioritised text view: core profile sections first, with
// posts/comments appended at the end and clearly labelled as social context.
// Used by the scoring orchestrator so engagement noise can't dominate.
export function buildScoringText(profile: LinkedInProfile): string {
  const parts: string[] = [];
  if (profile.headline) parts.push(`Headline: ${profile.headline}`);
  if (profile.location) parts.push(`Location: ${profile.location}`);
  const core: Array<[string, keyof LinkedInProfile]> = [
    ["About", "about"],
    ["Experience", "experience"],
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
    if (v) parts.push(`\n${label}:\n${v}`);
  }
  // Social context: capped + labelled. The prompt is also told to weight this
  // lower than core resume signal.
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
