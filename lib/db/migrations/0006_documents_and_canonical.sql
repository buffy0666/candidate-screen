-- Document model + canonical candidate enrichment.
--
-- Resumes table now distinguishes Resume artifacts from LinkedIn/Bio TXT
-- profile-text uploads, tracks recruiter-supplied received date / topic,
-- and supports a single "current" resume per candidate (with old ones
-- demoted to history rather than deleted).
--
-- Candidates table picks up canonical structured profile data plus a
-- per-field manual-edit tracker so weak parser updates can't blow away
-- recruiter curation.

CREATE TYPE "public"."document_type" AS ENUM('resume', 'linkedin_text', 'bio_text');--> statement-breakpoint

ALTER TABLE "resumes"
  ADD COLUMN IF NOT EXISTS "document_type" "public"."document_type" NOT NULL DEFAULT 'resume',
  ADD COLUMN IF NOT EXISTS "received_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "topic" text,
  ADD COLUMN IF NOT EXISTS "is_current" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "supersedes_resume_id" uuid REFERENCES "resumes"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "content_hash" text;--> statement-breakpoint

-- Backfill: classify existing rows by source_kind and pick the most-recent
-- resume per candidate as current. linkedin_text rows are never the current
-- resume; their document_type becomes linkedin_text.
UPDATE "resumes"
SET "document_type" = 'linkedin_text'
WHERE "source_kind" = 'linkedin_text';--> statement-breakpoint

UPDATE "resumes" r
SET "is_current" = TRUE
WHERE r."document_type" = 'resume'
  AND r."id" = (
    SELECT id FROM "resumes" r2
    WHERE r2."candidate_id" = r."candidate_id"
      AND r2."document_type" = 'resume'
    ORDER BY r2."created_at" DESC
    LIMIT 1
  );--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "resumes_current_idx"
  ON "resumes" ("candidate_id", "is_current");--> statement-breakpoint

ALTER TABLE "candidates"
  ADD COLUMN IF NOT EXISTS "summary" text,
  ADD COLUMN IF NOT EXISTS "profile" jsonb,
  ADD COLUMN IF NOT EXISTS "manual_edits" jsonb NOT NULL DEFAULT '{}'::jsonb;
