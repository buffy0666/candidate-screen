import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  jsonb,
  timestamp,
  unique,
  index,
  pgEnum,
  primaryKey,
  boolean,
} from "drizzle-orm/pg-core";

// ---------- enums ----------

export const userRoleEnum = pgEnum("user_role", [
  "admin",
  "manager",
  "recruiter",
]);

export const accountRoleEnum = pgEnum("account_role", [
  "manager",
  "recruiter",
]);

export const candidateStatusEnum = pgEnum("candidate_status", [
  "new",
  "sourced",
  "screening",
  "submitted",
  "placed",
  "rejected",
  "archived",
]);

export const outreachStateEnum = pgEnum("outreach_state", [
  "none",
  "contacted",
  "replied",
  "interested",
  "not_interested",
]);

export const submissionStateEnum = pgEnum("submission_state", [
  "none",
  "submitted",
  "shortlisted",
  "hired",
  "declined",
]);

export const importStatusEnum = pgEnum("import_status", [
  "complete",
  "needs_qc",
  "needs_update",
]);

export const documentTypeEnum = pgEnum("document_type", [
  "resume",
  "linkedin_text",
  "bio_text",
]);

export const identifierKindEnum = pgEnum("identifier_kind", [
  "linkedin",
  "email",
  "phone",
]);

export const matchStrengthEnum = pgEnum("match_strength", [
  "strong",
  "created",
  "weak_review",
]);

export const mergeStatusEnum = pgEnum("merge_status", [
  "open",
  "merged",
  "dismissed",
]);

export const scoreLabelEnum = pgEnum("score_label", [
  "great",
  "good",
  "fair",
  "poor",
]);

export const recommendationEnum = pgEnum("recommendation", [
  "advance",
  "review_manually",
  "hold",
  "reject",
]);

export const confidenceEnum = pgEnum("confidence", [
  "high",
  "medium",
  "low",
]);

export const gateStatusEnum = pgEnum("gate_status", [
  "meets",
  "borderline",
  "misses",
]);

export const assessmentStatusEnum = pgEnum("assessment_status", [
  "pending",
  "ok",
  "failed",
]);

export const extractionStatusEnum = pgEnum("extraction_status", [
  "pending",
  "ok",
  "failed",
]);

export const jobKindEnum = pgEnum("job_kind", [
  "parse_resume",
  "score_candidate",
  "draft_outreach",
  "fetch_resume_url",
]);

export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "running",
  "done",
  "failed",
]);

export const jdSourceEnum = pgEnum("jd_source", ["pasted", "uploaded"]);

// ---------- helpers ----------

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------- workspace ----------

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable("users", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  role: userRoleEnum("role").notNull().default("recruiter"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- accounts (client companies) ----------

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    domain: text("domain"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    orgSlug: unique("accounts_org_slug").on(t.orgId, t.slug),
    orgIdx: index("accounts_org_idx").on(t.orgId),
  }),
);

export type ScoringFactorDefinition = {
  key: string;
  label: string;
  weight: number;
  description: string;
};

export type ScoringRulesConfig = {
  methodology: string;
  factors: ScoringFactorDefinition[];
};

export const scoringRules = pgTable(
  "scoring_rules",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    methodology: text("methodology").notNull().default(""),
    factors: jsonb("factors").$type<ScoringFactorDefinition[]>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniquePerAccount: unique("scoring_rules_account_unique").on(t.accountId),
    byAccount: index("scoring_rules_account_idx").on(t.accountId),
  }),
);

export const accountAssignments = pgTable(
  "account_assignments",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: accountRoleEnum("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.accountId, t.userId] }),
    byUser: index("account_assignments_user_idx").on(t.userId),
  }),
);

// ---------- canonical candidates ----------

export const candidates = pgTable(
  "candidates",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    fullName: text("full_name"),
    email: text("email"),
    phone: text("phone"),
    location: text("location"),
    linkedinUrl: text("linkedin_url"),
    currentTitle: text("current_title"),
    yearsExperience: numeric("years_experience", { precision: 5, scale: 2 }),
    desiredSalary: numeric("desired_salary", { precision: 12, scale: 2 }),
    notes: text("notes"),
    resumeUrl: text("resume_url"),
    // Canonical short-form professional summary (free-text, recruiter-curated).
    summary: text("summary"),
    // Canonical structured profile data — skills, certifications, education,
    // experience items, etc. Parser can refresh selected sub-fields, but
    // recruiter edits set the corresponding key in `manualEdits` so later
    // weak parser output never overwrites curated values.
    profile: jsonb("profile").$type<ResumeProfile | null>(),
    // Per-field manual-edit tracker. A truthy entry means a recruiter has
    // edited that field, so refresh logic must not overwrite it from a
    // parser update unless the new evidence is much stronger.
    manualEdits: jsonb("manual_edits")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    orgEmailIdx: index("candidates_org_email_idx").on(t.orgId, t.email),
    orgNameIdx: index("candidates_org_name_idx").on(t.orgId, t.fullName),
  }),
);

export const candidateIdentifiers = pgTable(
  "candidate_identifiers",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    kind: identifierKindEnum("kind").notNull(),
    value: text("value").notNull(),
    normalizedValue: text("normalized_value").notNull(),
    source: text("source").notNull().default("import"),
    createdAt: createdAt(),
  },
  (t) => ({
    uniqueIdent: unique("candidate_identifiers_unique").on(
      t.orgId,
      t.kind,
      t.normalizedValue,
    ),
    byCandidate: index("candidate_identifiers_candidate_idx").on(
      t.candidateId,
    ),
  }),
);

// ---------- account-specific candidate context ----------

export const accountCandidates = pgTable(
  "account_candidates",
  {
    id: id(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    primaryRecruiterId: uuid("primary_recruiter_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    status: candidateStatusEnum("status").notNull().default("new"),
    outreachState: outreachStateEnum("outreach_state")
      .notNull()
      .default("none"),
    submissionState: submissionStateEnum("submission_state")
      .notNull()
      .default("none"),
    importStatus: importStatusEnum("import_status")
      .notNull()
      .default("needs_update"),
    notes: text("notes"),
    fitSummary: text("fit_summary"),
    sourceUrl: text("source_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniquePerAccount: unique("account_candidates_unique").on(
      t.accountId,
      t.candidateId,
    ),
    byAccount: index("account_candidates_account_idx").on(t.accountId),
    byRecruiter: index("account_candidates_recruiter_idx").on(
      t.accountId,
      t.primaryRecruiterId,
    ),
  }),
);

export const accountCandidateCollaborators = pgTable(
  "account_candidate_collaborators",
  {
    accountCandidateId: uuid("account_candidate_id")
      .notNull()
      .references(() => accountCandidates.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.accountCandidateId, t.userId] }),
    byUser: index("acc_cand_collab_user_idx").on(t.userId),
  }),
);

// ---------- imports ----------

export const importBatches = pgTable(
  "import_batches",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    filename: text("filename").notNull(),
    rowCount: integer("row_count").notNull().default(0),
    status: text("status").notNull().default("pending"),
    columnMap: jsonb("column_map").$type<Record<string, string>>(),
    errorLog: jsonb("error_log").$type<ImportRowError[]>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    byAccount: index("import_batches_account_idx").on(t.accountId),
  }),
);

export type ImportRowError = {
  row: number;
  field?: string;
  message: string;
};

export const importBatchCandidates = pgTable(
  "import_batch_candidates",
  {
    id: id(),
    importBatchId: uuid("import_batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    accountCandidateId: uuid("account_candidate_id")
      .notNull()
      .references(() => accountCandidates.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
    matchStrength: matchStrengthEnum("match_strength").notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    byBatch: index("ibc_batch_idx").on(t.importBatchId),
    byCandidate: index("ibc_candidate_idx").on(t.candidateId),
  }),
);

// ---------- merge suggestions ----------

export const candidateMergeSuggestions = pgTable(
  "candidate_merge_suggestions",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    candidateAId: uuid("candidate_a_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    candidateBId: uuid("candidate_b_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    score: numeric("score", { precision: 4, scale: 2 }),
    status: mergeStatusEnum("status").notNull().default("open"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    byOrg: index("merge_suggestions_org_idx").on(t.orgId, t.status),
  }),
);

// ---------- resumes ----------

export const resumes = pgTable(
  "resumes",
  {
    id: id(),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type").notNull(),
    originalFilename: text("original_filename").notNull(),
    // Cleaned, AI-friendly extraction (used by scoring).
    extractedText: text("extracted_text"),
    // Original uploaded text where applicable (TXT/HTML). Preserved verbatim
    // so we can re-parse with a better LinkedIn pipeline later without
    // requiring re-upload.
    rawText: text("raw_text"),
    // Structured profile payload — currently populated for LinkedIn TXT
    // captures. JSON-shape parallels lib/parsing/linkedin-text.ts
    // LinkedInProfile so it can evolve without a migration.
    profile: jsonb("profile").$type<ResumeProfile | null>(),
    sourceKind: text("source_kind").notNull().default("unknown"),
    // What the recruiter said this document IS, separate from sourceKind
    // (which is purely the file format). Drives whether we treat it as the
    // primary resume artifact or as profile-text enrichment.
    documentType: documentTypeEnum("document_type")
      .notNull()
      .default("resume"),
    // Recruiter-supplied date the document was received from the candidate
    // (often distinct from the upload timestamp).
    receivedAt: timestamp("received_at", { withTimezone: true }),
    // Free-text topic / target position for tailored resumes ("Director of
    // Product, Acme") or related JD context.
    topic: text("topic"),
    // True for the single current/primary resume per candidate. Old current
    // resumes are demoted (false) on replace, never deleted.
    isCurrent: boolean("is_current").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    supersedesResumeId: uuid("supersedes_resume_id"),
    // Hash of the cleaned text — used for cheap "did we already see this?"
    // dedup when refreshing canonical fields from a re-uploaded document.
    contentHash: text("content_hash"),
    extractionStatus: extractionStatusEnum("extraction_status")
      .notNull()
      .default("pending"),
    extractionError: text("extraction_error"),
    charCount: integer("char_count"),
    tokenEstimate: integer("token_estimate"),
    parserVersion: text("parser_version").notNull().default("v1"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    candidateIdx: index("resumes_candidate_idx").on(
      t.candidateId,
      t.createdAt,
    ),
    currentIdx: index("resumes_current_idx").on(t.candidateId, t.isCurrent),
  }),
);

// Stored shape for resumes.profile. Mirrors LinkedInProfile but kept here so
// the schema file is self-contained.
export type ResumeProfile = {
  name?: string;
  headline?: string;
  location?: string;
  about?: string;
  experience?: string;
  experienceItems?: ResumeExperienceItem[];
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

export type ResumeExperienceItem = {
  dates?: string;
  title?: string;
  company?: string;
  location?: string;
  description?: string;
};

// ---------- job descriptions ----------

export const jobDescriptions = pgTable(
  "job_descriptions",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    company: text("company"),
    rawText: text("raw_text").notNull(),
    source: jdSourceEnum("source").notNull().default("pasted"),
    parsed: jsonb("parsed").$type<ParsedJD>(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    byAccount: index("jds_account_idx").on(t.accountId),
  }),
);

export type ParsedJD = {
  requiredSkills: string[];
  niceToHave: string[];
  minYears: number | null;
  seniority: string | null;
  location: string | null;
  remotePolicy: "onsite" | "hybrid" | "remote" | "unspecified";
  workingHours: string | null;
  locationIsHardConstraint: boolean;
  qualifications: string[];
  domains: string[];
};

// ---------- assessments ----------

export const assessments = pgTable(
  "assessments",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    jobDescriptionId: uuid("job_description_id")
      .notNull()
      .references(() => jobDescriptions.id, { onDelete: "cascade" }),
    importBatchId: uuid("import_batch_id").references(() => importBatches.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    score: numeric("score", { precision: 5, scale: 2 }),
    label: scoreLabelEnum("label"),
    recommendation: recommendationEnum("recommendation"),
    confidence: confidenceEnum("confidence"),
    gateStatus: gateStatusEnum("gate_status"),
    totalYears: numeric("total_years", { precision: 5, scale: 2 }),
    relevantYears: numeric("relevant_years", { precision: 5, scale: 2 }),
    strengths: jsonb("strengths").$type<string[]>(),
    gaps: jsonb("gaps").$type<string[]>(),
    redFlags: jsonb("red_flags").$type<string[]>(),
    missingInfo: jsonb("missing_info").$type<string[]>(),
    factorScores: jsonb("factor_scores").$type<FactorScores>(),
    reasoningSummary: text("reasoning_summary"),
    clientSubmitText: text("client_submit_text"),
    clientRejectText: text("client_reject_text"),
    rawResponse: jsonb("raw_response"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    latencyMs: integer("latency_ms"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
    status: assessmentStatusEnum("status").notNull().default("pending"),
    errorMessage: text("error_message"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniqueRun: unique("assessments_unique_run").on(
      t.candidateId,
      t.jobDescriptionId,
      t.promptVersion,
    ),
    byJobScore: index("assessments_by_job_score").on(
      t.jobDescriptionId,
      t.score,
    ),
    byBatch: index("assessments_batch_idx").on(t.importBatchId),
  }),
);

export type FactorScores = Record<string, FactorResult>;

export type FactorResult = {
  score: number;
  evidence: string[];
  gaps: string[];
  applicable: boolean;
};

// ---------- outreach (deferred Phase 2 module — schema only) ----------

export const outreachDrafts = pgTable("outreach_drafts", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  candidateId: uuid("candidate_id")
    .notNull()
    .references(() => candidates.id, { onDelete: "cascade" }),
  jobDescriptionId: uuid("job_description_id").references(
    () => jobDescriptions.id,
    { onDelete: "set null" },
  ),
  subjectOptions: jsonb("subject_options").$type<string[]>(),
  primaryEmail: text("primary_email"),
  followupEmail: text("followup_email"),
  personalizationBullets: jsonb("personalization_bullets").$type<string[]>(),
  tone: text("tone").notNull().default("warm"),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  rawResponse: jsonb("raw_response"),
  status: text("status").notNull().default("pending"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- background jobs queue ----------

export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: jobKindEnum("kind").notNull(),
    payload: jsonb("payload").notNull(),
    status: jobStatusEnum("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    runAfter: timestamp("run_after", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    pickup: index("jobs_pickup_idx").on(t.status, t.runAfter),
  }),
);
