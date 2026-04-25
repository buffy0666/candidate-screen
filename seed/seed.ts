import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { eq, and } from "drizzle-orm";

import { db } from "../lib/db/client";
import {
  organizations,
  users,
  accounts,
  accountAssignments,
  accountCandidates,
  candidates,
  candidateIdentifiers,
  resumes,
  jobDescriptions,
} from "../lib/db/schema";
import { parseCsv } from "../lib/parsing/csv";
import { autoMapHeaders, type CanonicalField } from "../lib/import/columnMap";
import { normalizeRow } from "../lib/import/normalize";
import { extractHtmlText } from "../lib/parsing/html";
import { getProvider } from "../lib/ai/factory";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function ensureOrg(name: string) {
  const [existing] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.name, name))
    .limit(1);
  if (existing) return existing;
  const [inserted] = await db
    .insert(organizations)
    .values({ name })
    .returning();
  return inserted;
}

async function ensureUser(args: {
  email: string;
  orgId: string;
  role: "admin" | "manager" | "recruiter";
}) {
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, args.email))
    .limit(1);
  if (existing) return existing;
  const [inserted] = await db
    .insert(users)
    .values({ email: args.email, orgId: args.orgId, role: args.role })
    .returning();
  return inserted;
}

async function ensureAccount(args: {
  orgId: string;
  name: string;
  slug: string;
  domain?: string;
}) {
  const [existing] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.orgId, args.orgId), eq(accounts.slug, args.slug)))
    .limit(1);
  if (existing) return existing;
  const [inserted] = await db
    .insert(accounts)
    .values({
      orgId: args.orgId,
      name: args.name,
      slug: args.slug,
      domain: args.domain,
    })
    .returning();
  return inserted;
}

async function ensureAssignment(args: {
  accountId: string;
  userId: string;
  role: "manager" | "recruiter";
}) {
  await db
    .insert(accountAssignments)
    .values(args)
    .onConflictDoNothing();
}

function normEmail(v: string) {
  return v.toLowerCase().trim();
}

function normLinkedin(v: string) {
  return v.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").trim();
}

async function main() {
  const seedEmail = process.env.SEED_USER_EMAIL ?? "demo@example.com";

  const org = await ensureOrg("Demo Workspace");
  const adminUser = await ensureUser({
    email: seedEmail,
    orgId: org.id,
    role: "admin",
  });
  const recruiterUser = await ensureUser({
    email: "recruiter@example.com",
    orgId: org.id,
    role: "recruiter",
  });

  // Two demo accounts: Acme Corp (assigned to recruiter) and Globex (admin only)
  const acme = await ensureAccount({
    orgId: org.id,
    name: "Acme Corp",
    slug: "acme",
    domain: "acme.com",
  });
  const globex = await ensureAccount({
    orgId: org.id,
    name: "Globex Inc",
    slug: "globex",
    domain: "globex.com",
  });
  await ensureAssignment({
    accountId: acme.id,
    userId: recruiterUser.id,
    role: "recruiter",
  });

  const csvText = await readFile(join(__dirname, "candidates.csv"), "utf8");
  const table = parseCsv(csvText);
  const columnMap = autoMapHeaders(table.headers);

  for (const row of table.rows) {
    const mapped: Record<string, string> = {};
    for (const [src, canonical] of Object.entries(columnMap)) {
      const v = row[src];
      if (v) mapped[canonical as CanonicalField] = String(v).trim();
    }
    const { candidate: c } = normalizeRow(mapped);
    if (!c) continue;

    const [existing] = c.email
      ? await db
          .select()
          .from(candidates)
          .where(and(eq(candidates.orgId, org.id), eq(candidates.email, c.email)))
          .limit(1)
      : [];

    let candidateId: string;
    if (existing) {
      candidateId = existing.id;
    } else {
      const [inserted] = await db
        .insert(candidates)
        .values({
          orgId: org.id,
          firstName: c.firstName,
          lastName: c.lastName,
          fullName: c.fullName,
          email: c.email,
          phone: c.phone,
          location: c.location,
          linkedinUrl: c.linkedinUrl,
          currentTitle: c.currentTitle,
          yearsExperience:
            c.yearsExperience != null ? String(c.yearsExperience) : null,
          desiredSalary:
            c.desiredSalary != null ? String(c.desiredSalary) : null,
          notes: c.notes,
          resumeUrl: c.resumeUrl,
        })
        .returning({ id: candidates.id });
      candidateId = inserted.id;
    }

    // Identifiers (idempotent via unique index).
    if (c.email) {
      await db
        .insert(candidateIdentifiers)
        .values({
          orgId: org.id,
          candidateId,
          kind: "email",
          value: c.email,
          normalizedValue: normEmail(c.email),
          source: "seed",
        })
        .onConflictDoNothing();
    }
    if (c.linkedinUrl) {
      await db
        .insert(candidateIdentifiers)
        .values({
          orgId: org.id,
          candidateId,
          kind: "linkedin",
          value: c.linkedinUrl,
          normalizedValue: normLinkedin(c.linkedinUrl),
          source: "seed",
        })
        .onConflictDoNothing();
    }

    // Link this candidate to Acme as the demo account, owned by the
    // recruiter user. Admin-only Globex stays empty so we can demonstrate
    // that managers/recruiters can't see it.
    await db
      .insert(accountCandidates)
      .values({
        accountId: acme.id,
        candidateId,
        primaryRecruiterId: recruiterUser.id,
      })
      .onConflictDoNothing();

    const resumePath = row["resume_file_path"];
    if (resumePath) {
      const html = await readFile(join(__dirname, resumePath), "utf8").catch(
        () => null,
      );
      if (html) {
        const [hasResume] = await db
          .select({ id: resumes.id })
          .from(resumes)
          .where(eq(resumes.candidateId, candidateId))
          .limit(1);
        if (!hasResume) {
          const extracted = extractHtmlText(html);
          await db.insert(resumes).values({
            candidateId,
            storagePath: `seed/${resumePath}`,
            mimeType: "text/html",
            originalFilename: resumePath.split("/").pop() ?? "resume.html",
            extractedText: extracted.text,
            charCount: extracted.charCount,
            tokenEstimate: extracted.tokenEstimate,
            extractionStatus: "ok",
          });
        }
      }
    }
  }

  // Seed JD on Acme.
  const [jdExists] = await db
    .select({ id: jobDescriptions.id })
    .from(jobDescriptions)
    .where(
      and(
        eq(jobDescriptions.accountId, acme.id),
        eq(jobDescriptions.title, "Senior Backend Engineer — Payments"),
      ),
    )
    .limit(1);

  if (!jdExists) {
    const jdText = await readFile(join(__dirname, "job-description.md"), "utf8");
    const provider = await getProvider();
    let parsed = null;
    try {
      const res = await provider.extractJobDescription(jdText);
      parsed = res.value;
    } catch (err) {
      console.warn("JD extract skipped:", err instanceof Error ? err.message : err);
    }
    await db.insert(jobDescriptions).values({
      orgId: org.id,
      accountId: acme.id,
      title: "Senior Backend Engineer — Payments",
      company: "Acme Corp",
      rawText: jdText,
      source: "uploaded",
      parsed,
      createdBy: adminUser.id,
    });
  }

  console.log(
    `Seed complete. Demo workspace ready.\n` +
      `  admin       → ${seedEmail}\n` +
      `  recruiter   → recruiter@example.com (assigned to Acme Corp only)\n` +
      `Sign in to view the demo.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
