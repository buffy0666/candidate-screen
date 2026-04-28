import { NextResponse, type NextRequest } from "next/server";
import { extractResume } from "@/lib/parsing/resume";
import {
  extractCandidateFields,
  type ExtractedCandidateFields,
} from "@/lib/parsing/candidate-fields";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";
// Folder uploads can be sizable; bump the per-request limit so tesseract
// fallbacks don't get cut off on scanned-PDF-heavy folders.
export const maxDuration = 120;

const SUPPORTED_EXTS = [".pdf", ".html", ".htm", ".txt"];

type BatchPreviewItem = {
  filename: string;
  fields: ExtractedCandidateFields;
  sourceKind: string;
  charCount: number;
  warning?: string;
  error?: string;
};

type BatchPreviewSkipped = {
  filename: string;
  reason: string;
};

export type BatchPreviewResponse = {
  items: BatchPreviewItem[];
  skipped: BatchPreviewSkipped[];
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

  const items: BatchPreviewItem[] = [];
  const skipped: BatchPreviewSkipped[] = [];

  for (const entry of entries) {
    if (!(entry instanceof File)) continue;
    const filename = entry.name || "(unnamed)";
    const lower = filename.toLowerCase();
    const ext = SUPPORTED_EXTS.find((e) => lower.endsWith(e));
    if (!ext) {
      skipped.push({ filename, reason: "unsupported file type" });
      continue;
    }
    if (entry.size === 0) {
      skipped.push({ filename, reason: "empty file" });
      continue;
    }

    try {
      const bytes = new Uint8Array(await entry.arrayBuffer());
      const mimeType = entry.type || mimeFromExt(ext);
      const extracted = await extractResume({ bytes, mimeType, filename });
      const fields = extractCandidateFields(extracted);
      items.push({
        filename,
        fields,
        sourceKind: extracted.sourceKind,
        charCount: extracted.charCount,
        warning: extracted.warning,
      });
    } catch (err) {
      items.push({
        filename,
        fields: {},
        sourceKind: "unknown",
        charCount: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const body: BatchPreviewResponse = { items, skipped };
  return NextResponse.json(body);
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
