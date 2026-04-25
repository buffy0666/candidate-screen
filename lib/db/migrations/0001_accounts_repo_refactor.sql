-- Phase 2: introduce accounts as the workflow container, candidates as a
-- workspace-canonical repository, and account_candidates as the per-account
-- ownership/status row. The old `imports` table is replaced by
-- `import_batches`, which is account-scoped.

-- ---------- enums ----------

CREATE TYPE "public"."account_role" AS ENUM('manager', 'recruiter');--> statement-breakpoint
CREATE TYPE "public"."candidate_status" AS ENUM('new', 'sourced', 'screening', 'submitted', 'placed', 'rejected', 'archived');--> statement-breakpoint
CREATE TYPE "public"."identifier_kind" AS ENUM('linkedin', 'email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."match_strength" AS ENUM('strong', 'created', 'weak_review');--> statement-breakpoint
CREATE TYPE "public"."merge_status" AS ENUM('open', 'merged', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."outreach_state" AS ENUM('none', 'contacted', 'replied', 'interested', 'not_interested');--> statement-breakpoint
CREATE TYPE "public"."submission_state" AS ENUM('none', 'submitted', 'shortlisted', 'hired', 'declined');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'manager', 'recruiter');--> statement-breakpoint

-- ---------- users.role: text -> user_role enum ----------

ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."user_role" USING (
  CASE "role"
    WHEN 'admin' THEN 'admin'::"public"."user_role"
    WHEN 'manager' THEN 'manager'::"public"."user_role"
    ELSE 'recruiter'::"public"."user_role"
  END
);--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'recruiter';--> statement-breakpoint

-- ---------- accounts ----------

CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"domain" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_org_slug" UNIQUE("org_id","slug")
);--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_org_idx" ON "accounts" USING btree ("org_id");--> statement-breakpoint

CREATE TABLE "account_assignments" (
	"account_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "account_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_assignments_account_id_user_id_pk" PRIMARY KEY ("account_id","user_id")
);--> statement-breakpoint
ALTER TABLE "account_assignments" ADD CONSTRAINT "account_assignments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_assignments" ADD CONSTRAINT "account_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_assignments_user_idx" ON "account_assignments" USING btree ("user_id");--> statement-breakpoint

-- ---------- candidate identifiers + account_candidates + collaborators ----------

CREATE TABLE "candidate_identifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"kind" "identifier_kind" NOT NULL,
	"value" text NOT NULL,
	"normalized_value" text NOT NULL,
	"source" text DEFAULT 'import' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_identifiers_unique" UNIQUE("org_id","kind","normalized_value")
);--> statement-breakpoint
ALTER TABLE "candidate_identifiers" ADD CONSTRAINT "candidate_identifiers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_identifiers" ADD CONSTRAINT "candidate_identifiers_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "candidate_identifiers_candidate_idx" ON "candidate_identifiers" USING btree ("candidate_id");--> statement-breakpoint

CREATE TABLE "account_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"primary_recruiter_id" uuid,
	"status" "candidate_status" DEFAULT 'new' NOT NULL,
	"outreach_state" "outreach_state" DEFAULT 'none' NOT NULL,
	"submission_state" "submission_state" DEFAULT 'none' NOT NULL,
	"notes" text,
	"fit_summary" text,
	"source_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_candidates_unique" UNIQUE("account_id","candidate_id")
);--> statement-breakpoint
ALTER TABLE "account_candidates" ADD CONSTRAINT "account_candidates_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_candidates" ADD CONSTRAINT "account_candidates_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_candidates" ADD CONSTRAINT "account_candidates_primary_recruiter_id_users_id_fk" FOREIGN KEY ("primary_recruiter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_candidates_account_idx" ON "account_candidates" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "account_candidates_recruiter_idx" ON "account_candidates" USING btree ("account_id","primary_recruiter_id");--> statement-breakpoint

CREATE TABLE "account_candidate_collaborators" (
	"account_candidate_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_candidate_collaborators_account_candidate_id_user_id_pk" PRIMARY KEY ("account_candidate_id","user_id")
);--> statement-breakpoint
ALTER TABLE "account_candidate_collaborators" ADD CONSTRAINT "account_candidate_collaborators_account_candidate_id_account_candidates_id_fk" FOREIGN KEY ("account_candidate_id") REFERENCES "public"."account_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_candidate_collaborators" ADD CONSTRAINT "account_candidate_collaborators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "acc_cand_collab_user_idx" ON "account_candidate_collaborators" USING btree ("user_id");--> statement-breakpoint

-- ---------- candidate merge suggestions ----------

CREATE TABLE "candidate_merge_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"candidate_a_id" uuid NOT NULL,
	"candidate_b_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"score" numeric(4, 2),
	"status" "merge_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "candidate_merge_suggestions" ADD CONSTRAINT "candidate_merge_suggestions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_merge_suggestions" ADD CONSTRAINT "candidate_merge_suggestions_candidate_a_id_candidates_id_fk" FOREIGN KEY ("candidate_a_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_merge_suggestions" ADD CONSTRAINT "candidate_merge_suggestions_candidate_b_id_candidates_id_fk" FOREIGN KEY ("candidate_b_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merge_suggestions_org_idx" ON "candidate_merge_suggestions" USING btree ("org_id","status");--> statement-breakpoint

-- ---------- backfill: per-org default account ----------
-- Every existing org gets a "Default" account so that legacy candidates,
-- imports, JDs, and assessments have somewhere to live. Admins can rename
-- this later or move work to dedicated accounts.

INSERT INTO "accounts" ("org_id", "name", "slug")
SELECT "id", 'Default', 'default'
FROM "organizations"
ON CONFLICT ("org_id", "slug") DO NOTHING;--> statement-breakpoint

-- ---------- import_batches (replaces `imports`) ----------

CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"uploaded_by" uuid,
	"filename" text NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"column_map" jsonb,
	"error_log" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batches_account_idx" ON "import_batches" USING btree ("account_id");--> statement-breakpoint

-- Backfill existing imports rows into import_batches under each org's
-- default account. This preserves history; the legacy `imports` table is
-- dropped once it has been fully copied.

INSERT INTO "import_batches" (
  "id", "org_id", "account_id", "uploaded_by", "filename", "row_count",
  "status", "column_map", "error_log", "created_at", "updated_at"
)
SELECT
  i."id", i."org_id", a."id", i."uploaded_by", i."filename", i."row_count",
  i."status", i."column_map", i."error_log", i."created_at", i."updated_at"
FROM "imports" i
JOIN "accounts" a ON a."org_id" = i."org_id" AND a."slug" = 'default';--> statement-breakpoint

-- ---------- import_batch_candidates ----------

CREATE TABLE "import_batch_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_batch_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"account_candidate_id" uuid NOT NULL,
	"snapshot" jsonb,
	"match_strength" "match_strength" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "import_batch_candidates" ADD CONSTRAINT "import_batch_candidates_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_candidates" ADD CONSTRAINT "import_batch_candidates_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_candidates" ADD CONSTRAINT "import_batch_candidates_account_candidate_id_account_candidates_id_fk" FOREIGN KEY ("account_candidate_id") REFERENCES "public"."account_candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ibc_batch_idx" ON "import_batch_candidates" USING btree ("import_batch_id");--> statement-breakpoint
CREATE INDEX "ibc_candidate_idx" ON "import_batch_candidates" USING btree ("candidate_id");--> statement-breakpoint

-- ---------- backfill: account_candidates for every existing candidate ----------
-- Each legacy candidate is linked to the default account in its org. No
-- primary recruiter is set, since the legacy schema didn't track one.

INSERT INTO "account_candidates" ("account_id", "candidate_id")
SELECT a."id", c."id"
FROM "candidates" c
JOIN "accounts" a ON a."org_id" = c."org_id" AND a."slug" = 'default'
ON CONFLICT ("account_id", "candidate_id") DO NOTHING;--> statement-breakpoint

-- ---------- candidates: drop legacy source_import_id ----------

ALTER TABLE "candidates" DROP CONSTRAINT IF EXISTS "candidates_source_import_id_imports_id_fk";--> statement-breakpoint
ALTER TABLE "candidates" DROP COLUMN IF EXISTS "source_import_id";--> statement-breakpoint

-- ---------- assessments: account_id + import_batch_id ----------

ALTER TABLE "assessments" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "import_batch_id" uuid;--> statement-breakpoint

UPDATE "assessments" SET "account_id" = a."id"
FROM "accounts" a
WHERE a."org_id" = "assessments"."org_id" AND a."slug" = 'default';--> statement-breakpoint

ALTER TABLE "assessments" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessments_batch_idx" ON "assessments" USING btree ("import_batch_id");--> statement-breakpoint

-- ---------- job_descriptions: account_id ----------

ALTER TABLE "job_descriptions" ADD COLUMN "account_id" uuid;--> statement-breakpoint

UPDATE "job_descriptions" SET "account_id" = a."id"
FROM "accounts" a
WHERE a."org_id" = "job_descriptions"."org_id" AND a."slug" = 'default';--> statement-breakpoint

ALTER TABLE "job_descriptions" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "job_descriptions" ADD CONSTRAINT "job_descriptions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jds_account_idx" ON "job_descriptions" USING btree ("account_id");--> statement-breakpoint

-- ---------- outreach_drafts: account_id ----------

ALTER TABLE "outreach_drafts" ADD COLUMN "account_id" uuid;--> statement-breakpoint

UPDATE "outreach_drafts" SET "account_id" = a."id"
FROM "accounts" a
WHERE a."org_id" = "outreach_drafts"."org_id" AND a."slug" = 'default';--> statement-breakpoint

ALTER TABLE "outreach_drafts" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "outreach_drafts" ADD CONSTRAINT "outreach_drafts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- ---------- drop legacy `imports` table ----------

DROP TABLE "imports";
