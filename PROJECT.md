# Candidate Screen

## Overview
Candidate Screen is an AI-assisted candidate review platform.

The system should:
- import candidate metadata from CSV or Excel
- ingest candidate resumes from PDF and HTML sources
- parse and extract text from resumes and profile content
- compare candidates against a job description
- rank candidates from **Great / Good / Fair / Poor**
- use an AI provider abstraction so a paid frontier model can be used first, with a clean path to future **Llama** support

## Core Inputs
Each candidate record may include:
- first_name
- last_name
- full_name
- email
- phone
- location
- linkedin_url
- current_title
- years_experience
- desired_salary
- notes
- resume_file_path
- resume_url

Candidates may also have:
- PDF resume files
- HTML resume/profile pages

## Core Evaluation Goals
The platform should evaluate candidates against a job description using safer hiring factors such as:
- years of relevant experience
- skills match
- title and seniority match
- industry/domain fit
- location or timezone fit
- required qualifications
- evidence strength from the resume/profile

Avoid using age as a ranking factor.

## Recommended Stack
- Next.js
- TypeScript
- Tailwind CSS
- Supabase / Postgres
- AI provider abstraction with one initial frontier model implementation

## Phase 1: Candidate Assessment MVP
Build the core candidate assessment workflow:
1. Candidate import
   - upload CSV/XLSX
   - map columns
   - create candidate records
2. Resume ingestion
   - accept PDF and HTML
   - extract raw text
   - attach extracted text to candidate
3. Job description input
   - paste or upload job descriptions
4. AI scoring
   - compare each candidate to a selected job description
   - return:
     - numeric score
     - label: Great / Good / Fair / Poor
     - strengths
     - gaps
     - reasoning summary
5. Results UI
   - candidate list
   - candidate detail
   - job description detail
   - ranked results view
6. Model abstraction
   - one initial frontier model implementation
   - clean path to future Llama support

## Phase 2: Candidate Outreach Module
Build a secondary outreach module that drafts custom outbound emails for candidates.

This module should:
- generate personalized outreach emails using:
  - candidate profile data
  - resume content
  - LinkedIn data if available
  - job history and experience
  - target role or opportunity context
- support tone/style controls
- produce drafts that feel tailored, not generic
- highlight why the candidate is a fit for the opportunity
- mention relevant experience, background, or accomplishments pulled from the candidate data
- support future human review/editing before send

### Phase 2 Outputs
For each candidate, generate:
- subject line options
- primary email draft
- shorter follow-up draft
- personalization bullets / evidence points used in the draft

## Initial Claude Code Prompt
```text
We are starting a new project called candidate-screen in this repo.

I want you to scaffold an MVP for an AI-assisted candidate review platform.

Product goal:
- Import candidate metadata from CSV or Excel
- Each row may include fields like:
  - first_name
  - last_name
  - full_name
  - email
  - phone
  - location
  - linkedin_url
  - current_title
  - years_experience
  - desired_salary
  - notes
  - resume_file_path
  - resume_url
- Some candidates will also have an associated PDF or HTML resume/profile
- Parse and extract text from those files
- Let a user paste or upload a job description
- Compare candidates against the job description
- Rank candidates from Great / Good / Fair / Poor
- Use AI to generate the assessment
- Start with a paid frontier model, but architect it so we can later swap in Llama

Important constraint:
- Do NOT use age as a ranking factor
- Use safer hiring factors instead, like:
  - years of relevant experience
  - skills match
  - title/seniority match
  - industry/domain fit
  - location/timezone match
  - required qualifications
  - resume evidence strength

Technical direction:
- Use a practical modern full-stack TypeScript stack
- Prefer: Next.js, TypeScript, Tailwind, Supabase/Postgres
- Support uploads/imports for CSV, XLSX, PDF, and HTML
- Build a clean AI provider abstraction layer
- Store candidates, parsed resume text, job descriptions, assessments, and ranking results

MVP requirements:
1. Candidate import
   - upload CSV/XLSX
   - map incoming columns
   - create candidate records
2. Resume ingestion
   - accept PDF and HTML
   - extract raw text
   - attach extracted text to candidate
3. Job description input
   - paste or upload a JD
4. AI scoring
   - compare each candidate to a selected JD
   - return:
     - numeric score
     - label: Great / Good / Fair / Poor
     - strengths
     - gaps
     - reasoning summary
5. Results UI
   - candidate list
   - candidate detail
   - job description detail
   - ranked results view
6. Model abstraction
   - one initial frontier model implementation
   - clean path to future Llama support

Phase 1: Plan first
Before coding, give me:
- recommended architecture
- database schema
- import pipeline design
- resume parsing pipeline
- AI scoring pipeline
- ranking rubric
- legal/compliance concerns
- recommended first model provider

Phase 2: Candidate outreach module
Design a secondary module that drafts personalized outreach emails for candidates using:
- candidate metadata
- resume text
- LinkedIn URL/context if available
- job history and experience
- target role or opportunity context

This module should produce:
- subject line options
- one strong primary outreach email
- one shorter follow-up email
- bullet points showing the specific candidate facts used for personalization

Please include the Phase 2 architecture and data model in the plan, but keep implementation priority behind the core assessment MVP.

Phase 3: Scaffold
After the plan, scaffold the project:
- initialize the app
- create the basic folder structure
- create the schema/types
- create import flows
- create resume parsing utilities
- create job description flow
- create AI provider interface
- create scoring workflow
- create basic UI pages

Phase 4: Demo readiness
- add sample seed data
- add one sample CSV
- add one sample JD
- make the end-to-end flow testable

Deliverables:
- working scaffold
- clean README
- env var list
- notes for production hardening
- notes for future Llama migration

Please start by analyzing the repo state, then give me Phase 1 only first.
```
