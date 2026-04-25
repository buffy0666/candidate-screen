import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidates, imports } from "@/lib/db/schema";
import type { ImportRowError } from "@/lib/db/schema";
import { normalizeRow } from "./normalize";
import type { CanonicalField } from "./columnMap";

export async function commitImport(args: {
  orgId: string;
  filename: string;
  uploadedBy?: string;
  columnMap: Record<string, CanonicalField>;
  rows: Record<string, string>[];
}) {
  const [importRow] = await db
    .insert(imports)
    .values({
      orgId: args.orgId,
      uploadedBy: args.uploadedBy,
      filename: args.filename,
      rowCount: args.rows.length,
      status: "running",
      columnMap: args.columnMap,
    })
    .returning({ id: imports.id });

  const errors: ImportRowError[] = [];
  const inserted: string[] = [];
  const insertedCandidates: Array<{
    id: string;
    fullName: string;
    currentTitle: string | null;
    email: string | null;
    location: string | null;
  }> = [];

  for (let i = 0; i < args.rows.length; i++) {
    const source = args.rows[i];
    const mapped: Record<string, string> = {};
    for (const [sourceCol, canonical] of Object.entries(args.columnMap)) {
      const v = source[sourceCol];
      if (v && String(v).trim()) mapped[canonical] = String(v).trim();
    }
    const { candidate, errors: rowErrors } = normalizeRow(mapped);
    if (rowErrors.length) {
      rowErrors.forEach((m) => errors.push({ row: i + 2, message: m }));
    }
    if (!candidate) continue;

    if (candidate.email) {
      const existing = await db
        .select({ id: candidates.id })
        .from(candidates)
        .where(
          and(
            eq(candidates.orgId, args.orgId),
            eq(candidates.email, candidate.email),
          ),
        )
        .limit(1);
      if (existing[0]) {
        await db
          .update(candidates)
          .set({
            firstName: candidate.firstName,
            lastName: candidate.lastName,
            fullName: candidate.fullName,
            phone: candidate.phone,
            location: candidate.location,
            linkedinUrl: candidate.linkedinUrl,
            currentTitle: candidate.currentTitle,
            yearsExperience:
              candidate.yearsExperience != null
                ? String(candidate.yearsExperience)
                : null,
            desiredSalary:
              candidate.desiredSalary != null
                ? String(candidate.desiredSalary)
                : null,
            notes: candidate.notes,
            resumeUrl: candidate.resumeUrl,
            sourceImportId: importRow.id,
            updatedAt: new Date(),
          })
          .where(eq(candidates.id, existing[0].id));
        inserted.push(existing[0].id);
        insertedCandidates.push({
          id: existing[0].id,
          fullName:
            candidate.fullName ??
            [candidate.firstName, candidate.lastName].filter(Boolean).join(" ") ??
            candidate.email ??
            "Imported candidate",
          currentTitle: candidate.currentTitle,
          email: candidate.email,
          location: candidate.location,
        });
        continue;
      }
    }

    const [row] = await db
      .insert(candidates)
      .values({
        orgId: args.orgId,
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: candidate.phone,
        location: candidate.location,
        linkedinUrl: candidate.linkedinUrl,
        currentTitle: candidate.currentTitle,
        yearsExperience:
          candidate.yearsExperience != null
            ? String(candidate.yearsExperience)
            : null,
        desiredSalary:
          candidate.desiredSalary != null
            ? String(candidate.desiredSalary)
            : null,
        notes: candidate.notes,
        resumeUrl: candidate.resumeUrl,
        sourceImportId: importRow.id,
      })
      .returning({ id: candidates.id });
    inserted.push(row.id);
    insertedCandidates.push({
      id: row.id,
      fullName:
        candidate.fullName ??
        [candidate.firstName, candidate.lastName].filter(Boolean).join(" ") ??
        candidate.email ??
        "Imported candidate",
      currentTitle: candidate.currentTitle,
      email: candidate.email,
      location: candidate.location,
    });
  }

  await db
    .update(imports)
    .set({
      status: errors.length ? "completed_with_errors" : "completed",
      errorLog: errors,
      rowCount: args.rows.length,
      updatedAt: new Date(),
    })
    .where(eq(imports.id, importRow.id));

  return {
    importId: importRow.id,
    insertedIds: inserted,
    insertedCandidates,
    errors,
  };
}
