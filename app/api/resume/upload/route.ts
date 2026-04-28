import { NextResponse, type NextRequest } from "next/server";
import crypto from "node:crypto";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  resumes,
  accountCandidates,
  accountAssignments,
} from "@/lib/db/schema";
import { uploadResumeFile } from "@/lib/supabase/storage";
import { extractResume } from "@/lib/parsing/resume";
import { refreshCandidateFromExtraction } from "@/lib/import/refresh-candidate";
import { requireSession } from "@/lib/auth/context";

export const runtime = "nodejs";
export const maxDuration = 60;

type DocumentType = "resume" | "linkedin_text" | "bio_text";
type ReplaceMode = "keep_new" | "replace_current";

export async function POST(req: NextRequest) {
  const session = await requireSession();

  const form = await req.formData();
  const file = form.get("file");
  const candidateId = form.get("candidateId");
  if (!(file instanceof File) || typeof candidateId !== "string") {
    return new NextResponse("missing fields", { status: 400 });
  }

  const documentType = parseDocumentType(form.get("documentType"));
  const replaceMode = parseReplaceMode(form.get("replaceMode"));
  const topic = sanitizeTopic(form.get("topic"));
  const receivedAt = parseReceivedAt(form.get("receivedAt"));

  const [candidate] = await db
    .select({ id: candidates.id, orgId: candidates.orgId })
    .from(candidates)
    .where(eq(candidates.id, candidateId))
    .limit(1);
  if (!candidate || candidate.orgId !== session.orgId) {
    return new NextResponse("not found", { status: 404 });
  }

  if (session.role !== "admin") {
    const links = await db
      .select({ accountId: accountCandidates.accountId })
      .from(accountCandidates)
      .where(eq(accountCandidates.candidateId, candidateId));
    if (!links.length) {
      return new NextResponse("not found", { status: 404 });
    }
    const accountIds = links.map((l) => l.accountId);
    const [allowed] = await db
      .select({ accountId: accountAssignments.accountId })
      .from(accountAssignments)
      .where(
        and(
          eq(accountAssignments.userId, session.userId),
          inArray(accountAssignments.accountId, accountIds),
        ),
      )
      .limit(1);
    if (!allowed) {
      return new NextResponse("not found", { status: 404 });
    }
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = file.type || inferMime(file.name);
  const contentHash = crypto.createHash("sha256").update(bytes).digest("hex");

  // Determine current/archive flags up front so a single transactional
  // update keeps history coherent. Resumes:
  //   - first resume → isCurrent=true
  //   - keep_new + existing current → new resume is NOT current (history)
  //   - replace_current → new resume is current; old current becomes archived
  // LinkedIn / bio_text: never current.
  let supersedesResumeId: string | null = null;
  let demoteCurrent = false;
  let willBeCurrent = false;

  if (documentType === "resume") {
    const [existingCurrent] = await db
      .select({ id: resumes.id })
      .from(resumes)
      .where(
        and(
          eq(resumes.candidateId, candidateId),
          eq(resumes.isCurrent, true),
        ),
      )
      .limit(1);

    if (!existingCurrent) {
      willBeCurrent = true;
    } else if (replaceMode === "replace_current") {
      willBeCurrent = true;
      demoteCurrent = true;
      supersedesResumeId = existingCurrent.id;
    } else {
      willBeCurrent = false;
    }
  }

  let storagePath = "";
  try {
    const uploaded = await uploadResumeFile({
      candidateId,
      filename: file.name,
      mimeType,
      bytes,
    });
    storagePath = uploaded.storagePath;
  } catch (err) {
    storagePath = `local/${candidateId}/${Date.now()}-${file.name}`;
    console.warn("supabase upload failed — proceeding with extraction only", err);
  }

  if (demoteCurrent && supersedesResumeId) {
    await db
      .update(resumes)
      .set({
        isCurrent: false,
        archivedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(resumes.id, supersedesResumeId));
  }

  const [row] = await db
    .insert(resumes)
    .values({
      candidateId,
      storagePath,
      mimeType,
      originalFilename: file.name,
      extractionStatus: "pending",
      documentType,
      receivedAt,
      topic,
      isCurrent: willBeCurrent,
      supersedesResumeId,
      contentHash,
    })
    .returning({ id: resumes.id });

  try {
    const extracted = await extractResume({
      bytes,
      mimeType,
      filename: file.name,
    });
    await db
      .update(resumes)
      .set({
        extractedText: extracted.text,
        rawText: extracted.rawText,
        profile: extracted.profile,
        sourceKind: extracted.sourceKind,
        charCount: extracted.charCount,
        tokenEstimate: extracted.tokenEstimate,
        extractionStatus: "ok",
        extractionError: extracted.warning ?? null,
        updatedAt: new Date(),
      })
      .where(eq(resumes.id, row.id));

    // Canonical refresh — runs for both Resume and LinkedIn/Bio TXT
    // uploads, but its merge logic respects manual edits and weakness
    // signals, so it never blindly overwrites curated fields.
    const refresh = await refreshCandidateFromExtraction({
      candidateId,
      extraction: extracted,
    });

    return NextResponse.json({
      resumeId: row.id,
      charCount: extracted.charCount,
      sourceKind: extracted.sourceKind,
      documentType,
      isCurrent: willBeCurrent,
      hasStructuredProfile: !!extracted.profile,
      refresh,
    });
  } catch (err) {
    await db
      .update(resumes)
      .set({
        extractionStatus: "failed",
        extractionError: err instanceof Error ? err.message : String(err),
        updatedAt: new Date(),
      })
      .where(eq(resumes.id, row.id));
    return NextResponse.json(
      { resumeId: row.id, error: "extraction failed" },
      { status: 200 },
    );
  }
}

function parseDocumentType(v: FormDataEntryValue | null): DocumentType {
  if (typeof v !== "string") return "resume";
  if (v === "resume" || v === "linkedin_text" || v === "bio_text") return v;
  return "resume";
}

function parseReplaceMode(v: FormDataEntryValue | null): ReplaceMode {
  if (typeof v !== "string") return "keep_new";
  if (v === "keep_new" || v === "replace_current") return v;
  return "keep_new";
}

function sanitizeTopic(v: FormDataEntryValue | null): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 200);
}

function parseReceivedAt(v: FormDataEntryValue | null): Date | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function inferMime(name: string): string {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "application/pdf";
  if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
  if (n.endsWith(".txt")) return "text/plain";
  return "application/octet-stream";
}
