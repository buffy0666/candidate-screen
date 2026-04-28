-- Import Status on the account-candidate link.
--
-- Per the architecture rule, import provenance lives on the linking
-- table, not the canonical candidate. Anything created without human
-- review defaults to `needs_update`; manual entry can be marked
-- `complete` later by a recruiter.

CREATE TYPE "public"."import_status" AS ENUM('complete', 'needs_qc', 'needs_update');--> statement-breakpoint

ALTER TABLE "account_candidates"
  ADD COLUMN IF NOT EXISTS "import_status" "public"."import_status" NOT NULL DEFAULT 'needs_update';
