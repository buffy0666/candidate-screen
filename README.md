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

# 3. push schema to Postgres
npm run db:push

# 4. (optional) seed demo data
npm run seed

# 5. run dev server
npm run dev
```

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

## Demo flow

1. Sign in → seeded org is auto-created on first login.
2. Candidates → Import CSV → use `seed/candidates.csv`.
3. Each seeded candidate has a matching HTML resume in `seed/resumes/`; upload them on the candidate detail page.
4. Jobs → New JD → paste `seed/job-description.md`.
5. Go to the JD page and click "Score all candidates".
6. Assessments → view the ranked list with strengths, gaps, and factor scores.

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
app/              Next.js routes (UI + API)
  api/            Route handlers (import, resume, score, jobs, auth)
  candidates/     List, import, detail
  jobs/           List, new, detail
  assessments/    Ranked-results views
lib/
  ai/             Provider interface + Anthropic + Mock + prompts + zod schemas
  parsing/        CSV / XLSX / PDF / HTML extractors
  import/         Column mapping, normalization, commit
  scoring/        Orchestrator + rubric + label mapping
  db/             Drizzle schema + client
  supabase/       Server / browser / admin clients + storage helpers
components/       React UI components
seed/             Sample CSV, JD, resumes, and seed script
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
