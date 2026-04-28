import { NextResponse, type NextRequest } from "next/server";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  resumes,
  accountCandidates,
  accountAssignments,
} from "@/lib/db/schema";
import { createResumeSignedUrl, downloadResumeFile } from "@/lib/supabase/storage";
import { requireSession } from "@/lib/auth/context";

export const runtime = "nodejs";

export async function GET(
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

  // local/* storage paths are sentinel values for files we never managed
  // to push to Supabase. Stream the bytes back from the in-process buffer
  // is not possible (we don't keep them); tell the user to re-upload.
  if (resume.storagePath.startsWith("local/")) {
    return new NextResponse(
      "Original file was not stored remotely. Re-upload to make it downloadable.",
      { status: 410 },
    );
  }

  // Try a signed URL first (cheaper, lets the browser stream directly).
  // Fall back to a server-side download if the storage backend can't
  // produce one — useful in dev when public buckets are misconfigured.
  try {
    const signed = await createResumeSignedUrl(resume.storagePath);
    return NextResponse.redirect(signed, { status: 302 });
  } catch {
    try {
      const { bytes, mimeType } = await downloadResumeFile(resume.storagePath);
      const ab = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const body = new Blob([ab], {
        type: mimeType || resume.mimeType || "application/octet-stream",
      });
      return new NextResponse(body, {
        status: 200,
        headers: {
          "content-type": mimeType || resume.mimeType || "application/octet-stream",
          "content-disposition": `inline; filename="${encodeURIComponent(resume.originalFilename)}"`,
          "cache-control": "private, max-age=30",
        },
      });
    } catch {
      return new NextResponse("file unavailable", { status: 404 });
    }
  }
}
