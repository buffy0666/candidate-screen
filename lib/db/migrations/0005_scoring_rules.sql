CREATE TABLE IF NOT EXISTS "scoring_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "methodology" text NOT NULL DEFAULT '',
  "factors" jsonb NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "scoring_rules_account_unique" UNIQUE("account_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scoring_rules_account_idx" ON "scoring_rules" ("account_id");
