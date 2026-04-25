import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";

import { db } from "../lib/db/client";
import {
  organizations,
  users,
  candidates,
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

async function main() {
  const seedEmail = process.env.SEED_USER_EMAIL ?? "demo@example.com";

  let [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.name, "Demo Workspace"))
    .limit(1);
  if (!org) {
    const inserted = await db
      .insert(organizations)
      .values({ name: "Demo Workspace" })
      .returning();
    org = inserted[0];
  }

  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, seedEmail))
    .limit(1);
  if (!user) {
    const inserted = await db
      .insert(users)
      .values({ email: seedEmail, orgId: org.id, role: "admin" })
      .returning();
    user = inserted[0];
  }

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

    const existing = await db
      .select()
      .from(candidates)
      .where(eq(candidates.email, c.email ?? ""))
      .limit(1);
    let candidateId: string;
    if (existing[0]) {
      candidateId = existing[0].id;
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

    const resumePath = row["resume_file_path"];
    if (resumePath) {
      const html = await readFile(join(__dirname, resumePath), "utf8").catch(
        () => null,
      );
      if (html) {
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
    title: "Senior Backend Engineer — Payments",
    company: "Demo Co",
    rawText: jdText,
    source: "uploaded",
    parsed,
    createdBy: user.id,
  });

  console.log(
    "Seed complete. Sign in as",
    seedEmail,
    "to view the demo workspace.",
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
