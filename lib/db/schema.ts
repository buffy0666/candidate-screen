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
} from "drizzle-orm/pg-core";

export const scoreLabelEnum = pgEnum("score_label", [
  "great",
  "good",
  "fair",
  "poor",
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

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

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
  role: text("role").notNull().default("recruiter"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const imports = pgTable("imports", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  filename: text("filename").notNull(),
  rowCount: integer("row_count").notNull().default(0),
  status: text("status").notNull().default("pending"),
  columnMap: jsonb("column_map").$type<Record<string, string>>(),
  errorLog: jsonb("error_log").$type<ImportRowError[]>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type ImportRowError = {
  row: number;
  field?: string;
  message: string;
};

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
    sourceImportId: uuid("source_import_id").references(() => imports.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    orgEmailIdx: index("candidates_org_email_idx").on(t.orgId, t.email),
    orgNameIdx: index("candidates_org_name_idx").on(t.orgId, t.fullName),
  }),
);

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
    extractedText: text("extracted_text"),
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
  }),
);

export const jobDescriptions = pgTable("job_descriptions", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  company: text("company"),
  rawText: text("raw_text").notNull(),
  source: jdSourceEnum("source").notNull().default("pasted"),
  parsed: jsonb("parsed").$type<ParsedJD>(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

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

export const assessments = pgTable(
  "assessments",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    jobDescriptionId: uuid("job_description_id")
      .notNull()
      .references(() => jobDescriptions.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    score: numeric("score", { precision: 5, scale: 2 }),
    label: scoreLabelEnum("label"),
    strengths: jsonb("strengths").$type<string[]>(),
    gaps: jsonb("gaps").$type<string[]>(),
    factorScores: jsonb("factor_scores").$type<FactorScores>(),
    reasoningSummary: text("reasoning_summary"),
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
  }),
);

export type FactorScores = {
  skillsMatch: FactorResult;
  yearsExperience: FactorResult;
  titleSeniority: FactorResult;
  industryDomain: FactorResult;
  qualifications: FactorResult;
  locationConstraint: FactorResult;
  evidenceStrength: FactorResult;
};

export type FactorResult = {
  score: number;
  evidence: string[];
  gaps: string[];
  applicable: boolean;
};

export const outreachDrafts = pgTable("outreach_drafts", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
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

export type DbSchema = {
  organizations: typeof organizations;
  users: typeof users;
  imports: typeof imports;
  candidates: typeof candidates;
  resumes: typeof resumes;
  jobDescriptions: typeof jobDescriptions;
  assessments: typeof assessments;
  outreachDrafts: typeof outreachDrafts;
  jobs: typeof jobs;
};
