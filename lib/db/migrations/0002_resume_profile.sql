-- Add structured profile + raw text columns to resumes.
--
-- Motivation: support LinkedIn TXT captures, where we want to preserve the
-- raw uploaded text and additionally extract structured profile fields
-- (about / experience / education / skills / etc.) without losing fidelity.

ALTER TABLE "resumes" ADD COLUMN IF NOT EXISTS "raw_text" text;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN IF NOT EXISTS "profile" jsonb;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN IF NOT EXISTS "source_kind" text NOT NULL DEFAULT 'unknown';
