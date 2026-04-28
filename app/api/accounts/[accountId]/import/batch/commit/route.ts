import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { resumes } from "@/lib/db/schema";
import { commitImport } from "@/lib/import/commit";
import { CANONICAL_FIELDS } from "@/lib/import/columnMap";
import { extractResume } from "@/lib/parsing/resume";
import { extractCandidateFields } from "@/lib/parsing/candidate-fields";
import { uploadResumeFile } from "@/lib/supabase/storage";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";
export const maxDuration = 120;

const SUPPORTED_EXTS = [".pdf", ".html", ".htm", ".txt"] as const;

type PreparedImport = {
  filename: string;
  bytes: Uint8Array;
  mimeType: string;
  row: Record<string, string>;
  extracted: Awaited<ReturnType<typeof extractResume>>;
};

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const { accountId } = await params;
  const session = await requireSession();
  try {
    await requireAccountAccess(session, accountId);
  } catch {
    return new NextResponse("not found", { status: 404 });
  }

  const form = await req.formData();
  const entries = form.getAll("files");
  if (!entries.length) {
    return new NextResponse("no files", { status: 400 });
  }

  const prepared: PreparedImport[] = [];

  for (const entry of entries) {
    if (!(entry instanceof File)) continue;
    const filename = entry.name || "(unnamed)";
    const lower = filename.toLowerCase();
    const ext = SUPPORTED_EXTS.find((value) => lower.endsWith(value));
    if (!ext || entry.size === 0) continue;

    try {
      const bytes = new Uint8Array(await entry.arrayBuffer());
      const mimeType = entry.type || mimeFromExt(ext);
      const extracted = await extractResume({ bytes, mimeType, filename });
      const fields = extractCandidateFields(extracted);
      const row = Object.fromEntries(
        Object.entries(fields)
          .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
          .map(([key, value]) => [key, value.trim()]),
      );

      if (!row.full_name && !row.email) continue;

      prepared.push({
        filename,
        bytes,
        mimeType,
        row,
        extracted,
      });
    } catch {
      continue;
    }
  }

  if (!prepared.length) {
    return new NextResponse(
      "No candidates could be extracted with at least a name or an email.",
      { status: 400 },
    );
  }

  const result = await commitImport({
    orgId: session.orgId,
    accountId,
    uploadedBy: session.userId,
    filename: `batch-${prepared.length}-files`,
    columnMap: Object.fromEntries(CANONICAL_FIELDS.map((field) => [field, field])),
    rows: prepared.map((item) => item.row),
    importStatus: "needs_update",
  });

  await Promise.all(
    prepared.map(async (item, index) => {
      const candidateId = result.insertedCandidateIds[index];
      if (!candidateId) return;

      let storagePath = "";
      try {
        const uploaded = await uploadResumeFile({
          candidateId,
          filename: item.filename,
          mimeType: item.mimeType,
          bytes: item.bytes,
        });
        storagePath = uploaded.storagePath;
      } catch {
        storagePath = `local/${candidateId}/${Date.now()}-${item.filename}`;
      }

      await db.insert(resumes).values({
        candidateId,
        storagePath,
        mimeType: item.mimeType,
        originalFilename: item.filename,
        extractionStatus: "ok",
        extractionError: item.extracted.warning ?? null,
        extractedText: item.extracted.text,
        rawText: item.extracted.rawText,
        profile: item.extracted.profile,
        sourceKind: item.extracted.sourceKind,
        charCount: item.extracted.charCount,
        tokenEstimate: item.extracted.tokenEstimate,
      });
    }),
  );

  return NextResponse.json(result);
}

function mimeFromExt(ext: string): string {
  switch (ext) {
    case ".pdf":
      return "application/pdf";
    case ".html":
    case ".htm":
      return "text/html";
    case ".txt":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
}
