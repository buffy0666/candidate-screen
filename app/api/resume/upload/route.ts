import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidates, resumes } from "@/lib/db/schema";
import { uploadResumeFile } from "@/lib/supabase/storage";
import { extractResume } from "@/lib/parsing/resume";
import { requireOrgAndUser } from "@/lib/org";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { orgId } = await requireOrgAndUser();

  const form = await req.formData();
  const file = form.get("file");
  const candidateId = form.get("candidateId");
  if (!(file instanceof File) || typeof candidateId !== "string") {
    return new NextResponse("missing fields", { status: 400 });
  }

  const [candidate] = await db
    .select({ id: candidates.id, orgId: candidates.orgId })
    .from(candidates)
    .where(eq(candidates.id, candidateId))
    .limit(1);
  if (!candidate || candidate.orgId !== orgId) {
    return new NextResponse("not found", { status: 404 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = file.type || inferMime(file.name);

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

  const [row] = await db
    .insert(resumes)
    .values({
      candidateId,
      storagePath,
      mimeType,
      originalFilename: file.name,
      extractionStatus: "pending",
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
        charCount: extracted.charCount,
        tokenEstimate: extracted.tokenEstimate,
        extractionStatus: "ok",
        extractionError: extracted.warning ?? null,
        updatedAt: new Date(),
      })
      .where(eq(resumes.id, row.id));
    return NextResponse.json({ resumeId: row.id, charCount: extracted.charCount });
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

function inferMime(name: string): string {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "application/pdf";
  if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
  if (n.endsWith(".txt")) return "text/plain";
  return "application/octet-stream";
}
