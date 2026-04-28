-- Assessment v2: recruiter-grade output.
--
-- Adds: recommendation / confidence / gate status enums, top-line
-- total + relevant years, red-flag and missing-info buckets, and
-- client-facing submit/reject paragraphs.

CREATE TYPE "public"."recommendation" AS ENUM('advance', 'review_manually', 'hold', 'reject');--> statement-breakpoint
CREATE TYPE "public"."confidence" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TYPE "public"."gate_status" AS ENUM('meets', 'borderline', 'misses');--> statement-breakpoint

ALTER TABLE "assessments"
  ADD COLUMN IF NOT EXISTS "recommendation" "public"."recommendation",
  ADD COLUMN IF NOT EXISTS "confidence" "public"."confidence",
  ADD COLUMN IF NOT EXISTS "gate_status" "public"."gate_status",
  ADD COLUMN IF NOT EXISTS "total_years" numeric(5, 2),
  ADD COLUMN IF NOT EXISTS "relevant_years" numeric(5, 2),
  ADD COLUMN IF NOT EXISTS "red_flags" jsonb,
  ADD COLUMN IF NOT EXISTS "missing_info" jsonb,
  ADD COLUMN IF NOT EXISTS "client_submit_text" text,
  ADD COLUMN IF NOT EXISTS "client_reject_text" text;
