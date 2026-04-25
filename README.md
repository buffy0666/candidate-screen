# Candidate Screen

AI-assisted candidate review. Import candidates from CSV/XLSX, ingest PDF/HTML resumes, paste a job description, and get ranked assessments — all backed by a provider-agnostic AI layer.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind
- Supabase Postgres + Storage + Magic-link Auth
- Drizzle ORM
- AI provider abstraction — Anthropic Claude (default) or a MockProvider for offline demo
- `pdf-parse`, `@mozilla/readability`, Papaparse, SheetJS

## Setup

```bash
# 1. install
npm install

# 2. configure env
cp .env.example .env.local
# fill in DATABASE_URL, Supabase keys, ANTHROPIC_API_KEY (or set AI_PROVIDER=mock)

# 3. apply migrations
#    (the Phase 2 refactor ships as a generated migration with a backfill;
#    db:push alone can't safely express the imports → import_batches rename)
npm run db:migrate

# 4. (optional) seed demo data
npm run seed

# 5. run dev server
npm run dev
```

After migrations have been applied, `npm run db:push` is fine again for additive schema work.

Open http://localhost:3000 and sign in with a magic link.

## Environment variables

See `.env.example`. Highlights:

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Supabase or local) |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client-side Supabase SDK (auth) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side admin operations (resume storage) |
| `SUPABASE_RESUME_BUCKET` | Private bucket name, default `resumes` |
| `AI_PROVIDER` | `anthropic` or `mock` |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | Anthropic creds; model defaults to `claude-sonnet-4-6` |

If `AI_PROVIDER` is unset and an Anthropic key is present, Anthropic is used; otherwise the MockProvider runs so the UI is fully demoable without a live key.

## Workspace model

Phase 2 of this project introduced a multi-account workspace shape:

- An **organization** is a single workspace.
- An **account** is a client company (e.g. "Acme Corp") and is the workflow container — every import, JD, and assessment lives under one account.
- A **candidate** is a workspace-canonical repository record. The same canonical candidate can be linked to multiple accounts via `account_candidates` rows, each with its own ownership, status, notes, and source context.
- **Roles**: `admin` sees every account in the workspace plus the global candidate repository. `manager` and `recruiter` only see candidates and JDs through accounts they are assigned to (`account_assignments`).
- A user importing into an account becomes the default `primary_recruiter` for newly-created `account_candidates`. Existing links keep their current owner.
- Cross-account candidate matching is per-workspace, not cross-tenant — a candidate is never deduped between two different orgs.

## Demo flow

1. Sign in → seeded org is auto-created on first login (the seeded admin email defaults to `demo@example.com`).
2. Pick an account on `/accounts` (the seed data ships with `Acme Corp` and `Globex Inc`).
3. Inside an account: **Imports → New** → upload `seed/candidates.csv` and run an assessment against the seeded JD.
4. Each seeded candidate has a matching HTML resume in `seed/resumes/`; upload them on the candidate detail page within the account.
5. **Jobs → New JD** to add another JD scoped to that account (Globex also ships with a seeded JD).
6. **Assessments** → view the ranked list with strengths, gaps, and factor scores. The seed populates a handful of demo assessments on Acme so the ranked list is non-empty out of the box.
7. On any per-account candidate page, edit the **Recruiter team** section to reassign the primary recruiter or add collaborators.
8. **Repository** (admin only) → see every canonical candidate in the workspace and which accounts they appear in.
9. **Merges** (admin only) → review pairs of candidates flagged as possible duplicates. Either dismiss (keep both separate) or merge — merging preserves identifiers, resumes, assessments, and per-account context on the surviving record.
10. **Admin → Accounts / Users** → create new accounts, rename or re-slug an existing one, and assign managers / recruiters.

Set `SEED_SKIP_ASSESSMENTS=1` to skip the demo scoring pass if you're running the seed without an AI provider and want it to finish faster.

## Ranking rubric

Score is 0–100 from a weighted factor aggregate (computed in code, not by the model):

| Factor | Weight |
|---|---|
| Skills match | 25 |
| Relevant years of experience | 20 |
| Title/seniority match | 15 |
| Industry/domain fit | 15 |
| Required qualifications | 15 |
| Location/timezone (only when JD has a real constraint) | 5 |
| Resume evidence strength | 5 |

Label thresholds: `great` ≥ 80, `good` 65–79, `fair` 45–64, `poor` < 45.

**Location is only scored when the JD has a real constraint** (onsite-required, hybrid-with-named-office, regional hiring limits, required timezone overlap). When there is no real constraint the factor is marked `applicable=false` and the weight redistributes across the remaining factors.

## Prohibited factors

The scoring prompt forbids: age, DOB, graduation year as age proxy, gender, race, national origin, religion, disability, pregnancy, marital/family status, photo cues, and names as proxy for protected class.

## Project layout

```
app/                          Next.js routes (UI + API)
  accounts/[accountId]/       Per-account workflow (candidates, imports, JDs, assessments)
  admin/                      Admin-only: account & user management
  repository/                 Admin-only: workspace-canonical candidate browser
  candidates,jobs,            Legacy global URLs — redirect to /accounts
    assessments/
  api/
    accounts/[accountId]/     Account-scoped API (import, score, jds)
    admin/                    Admin-only API
    resume/upload             Resume upload (verifies account access)
    auth/callback             Supabase magic-link callback
lib/
  auth/context.ts             Session, role, requireAdmin, requireAccountAccess
  ai/                         Provider interface + Anthropic + Mock + prompts + zod schemas
  parsing/                    CSV / XLSX / PDF / HTML extractors
  import/                     Column mapping, normalization, identifier-aware commit
  scoring/                    Orchestrator + rubric + label mapping
  db/                         Drizzle schema + client + migrations
  supabase/                   Server / browser / admin clients + storage helpers
components/                   React UI components
seed/                         Sample CSV, JD, resumes, and seed script
```

## Production hardening

Before putting this in front of real candidates:

- **RLS.** Turn on Row-Level Security on every table and write policies keyed on `org_id`. The schema has the columns; policies still need to be written.
- **Service-role boundary.** Only use `SUPABASE_SERVICE_ROLE_KEY` in server routes; never expose it to the client.
- **Resume bucket.** Make it private. Serve resumes via signed URLs, not public links.
- **Rate limits.** Add per-user rate limits on `/api/score/run` and `/api/resume/upload` (Upstash Ratelimit or Vercel KV).
- **Background jobs.** For batches > ~100 candidates, move scoring off the request path. The `jobs` table and `JobKind` enum are already there. Add a worker (Inngest, Supabase Edge Function, or a cron'd route that drains the queue with row-level locks).
- **Anthropic zero-retention.** Configure zero-retention on the production API key so prompts and completions aren't stored by the provider.
- **PII minimization.** Strip phone numbers, street addresses, and email from scoring prompts — none of them help the model score, and they shouldn't cross the provider boundary.
- **Bias auditing.** Add a scheduled job that samples assessments and reports score distributions across cohorts. The raw response and factor scores are persisted for this.
- **Audit log.** Every assessment already records `provider`, `model`, `prompt_version`, `raw_response`, tokens, latency. Surface this to admins in the UI.
- **PDF edge cases.** `pdf-parse` handles text-layer PDFs well but not image-only scans. Add OCR (Tesseract or Document AI) before shipping to users who submit scanned resumes.
- **Human-in-the-loop.** UI must make it clear that scores are a recommendation, not a decision. Do not add auto-reject workflows.
- **Candidate notice.** If deployed in jurisdictions like NYC (Local Law 144), candidates must be notified that an AEDT is in use and the tool may require an annual bias audit.
- **Deletion.** Implement hard-delete for a candidate and cascade through resumes, assessments, outreach drafts (already wired in schema), plus storage objects (not yet).

## Future: Llama migration

The `LLMProvider` interface in `lib/ai/provider.ts` is the full contract. To add a Llama provider:

1. Create `lib/ai/llama.ts` implementing `LLMProvider`.
2. Pick a host:
   - **Together AI / Groq / Fireworks** — OpenAI-compatible HTTP, cheapest path.
   - **AWS Bedrock** — managed, good for enterprise.
   - **Self-hosted vLLM or Ollama** — fine for internal tools; plan for structured output via JSON-mode or guided decoding.
3. Keep the exact same prompts — they're plain TS strings in `lib/ai/prompts/`, no provider-specific instructions.
4. For structured output, use guided/constrained decoding on the inference server (vLLM `guided_json`, or llama.cpp grammars). Fall back to response repair (parse → repair → reparse) if not available.
5. Wire into `lib/ai/factory.ts` with a new `AI_PROVIDER=llama` branch.
6. Validate parity: run both providers on the seed data and compare label distributions before switching prod traffic.

Nothing in the app outside `lib/ai/` should need changes.

## Phase 2 — Outreach module

Schema (`outreach_drafts`), zod result shape (`OutreachResultSchema`), and prompt (`lib/ai/prompts/outreach.ts`) are in place. The provider interface already exposes `draftOutreach`. To ship:

1. Add `/app/outreach/[candidateId]/page.tsx` with a form for opportunity context + tone.
2. Add `/app/api/outreach/route.ts` that calls `provider.draftOutreach`, verifies each `personalizationBullet` appears in the resume or candidate fields (reject-and-retry on hallucination), persists to `outreach_drafts`.
3. Render subject options, primary email, follow-up, and personalization bullets for recruiter review. No automated send.

## License

Internal scaffold — no license applied.
