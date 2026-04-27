import { NextResponse, type NextRequest } from "next/server";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  resumes,
  accountCandidates,
  accountAssignments,
} from "@/lib/db/schema";
import { downloadResumeFile } from "@/lib/supabase/storage";
import { extractResume } from "@/lib/parsing/resume";
import { requireSession } from "@/lib/auth/context";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ resumeId: string }> },
) {
  const session = await requireSession();
  const { resumeId } = await params;

  const [resume] = await db
    .select({
      id: resumes.id,
      candidateId: resumes.candidateId,
      storagePath: resumes.storagePath,
      mimeType: resumes.mimeType,
      originalFilename: resumes.originalFilename,
      candidateOrgId: candidates.orgId,
    })
    .from(resumes)
    .innerJoin(candidates, eq(candidates.id, resumes.candidateId))
    .where(eq(resumes.id, resumeId))
    .limit(1);

  if (!resume || resume.candidateOrgId !== session.orgId) {
    return new NextResponse("not found", { status: 404 });
  }

  if (session.role !== "admin") {
    const links = await db
      .select({ accountId: accountCandidates.accountId })
      .from(accountCandidates)
      .where(eq(accountCandidates.candidateId, resume.candidateId));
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

  if (resume.storagePath.startsWith("local/")) {
    return new NextResponse(
      "Original file is not available in storage. Please re-upload it to run extraction again.",
      { status: 400 },
    );
  }

  await db
    .update(resumes)
    .set({
      extractionStatus: "pending",
      extractionError: null,
      updatedAt: new Date(),
    })
    .where(eq(resumes.id, resume.id));

  try {
    const downloaded = await downloadResumeFile(resume.storagePath);
    const extracted = await extractResume({
      bytes: downloaded.bytes,
      mimeType: downloaded.mimeType || resume.mimeType,
      filename: resume.originalFilename,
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
      .where(eq(resumes.id, resume.id));

    return NextResponse.json({
      resumeId: resume.id,
      charCount: extracted.charCount,
      sourceKind: extracted.sourceKind,
      hasStructuredProfile: !!extracted.profile,
    });
  } catch (err) {
    await db
      .update(resumes)
      .set({
        extractionStatus: "failed",
        extractionError: err instanceof Error ? err.message : String(err),
        updatedAt: new Date(),
      })
      .where(eq(resumes.id, resume.id));

    return NextResponse.json(
      { resumeId: resume.id, error: "extraction failed" },
      { status: 200 },
    );
  }
}
