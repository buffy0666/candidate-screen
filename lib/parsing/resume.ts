import { extractPdfText } from "./pdf";
import { extractHtmlText } from "./html";
import {
  parseLinkedInText,
  type LinkedInProfile,
} from "./linkedin-text";

export type ResumeSourceKind = "pdf" | "html" | "txt" | "linkedin_text";

export type ResumeExtractResult = {
  // Cleaned, AI-friendly text. For LinkedIn TXT this is a reconstructed
  // section-ordered view; for everything else this is the prior cleaned text.
  text: string;
  // The original uploaded text where applicable (TXT/HTML). PDFs get the
  // first-pass extracted text instead — pdf-parse already gives us text and
  // we don't keep the binary.
  rawText: string | null;
  charCount: number;
  tokenEstimate: number;
  sourceKind: ResumeSourceKind;
  profile: LinkedInProfile | null;
  warning?: string;
};

const TXT_MAX_CHARS = 200_000;

export async function extractResume(args: {
  bytes: Uint8Array | Buffer;
  mimeType: string;
  filename: string;
}): Promise<ResumeExtractResult> {
  const mt = args.mimeType.toLowerCase();
  const lowerName = args.filename.toLowerCase();

  if (mt.includes("pdf") || lowerName.endsWith(".pdf")) {
    const r = await extractPdfText(args.bytes);
    return {
      text: r.text,
      rawText: r.text,
      charCount: r.charCount,
      tokenEstimate: r.tokenEstimate,
      sourceKind: "pdf",
      profile: null,
      warning: r.warning,
    };
  }

  if (mt.includes("html") || lowerName.endsWith(".html") || lowerName.endsWith(".htm")) {
    const html = Buffer.from(args.bytes).toString("utf8");
    const r = extractHtmlText(html);
    return {
      text: r.text,
      rawText: html.slice(0, TXT_MAX_CHARS),
      charCount: r.charCount,
      tokenEstimate: r.tokenEstimate,
      sourceKind: "html",
      profile: null,
      warning: r.warning,
    };
  }

  if (mt.startsWith("text/") || lowerName.endsWith(".txt")) {
    const raw = Buffer.from(args.bytes).toString("utf8");
    const truncatedRaw = raw.slice(0, TXT_MAX_CHARS);
    const li = parseLinkedInText({
      text: truncatedRaw,
      filename: args.filename,
    });
    if (li.isLinkedIn) {
      const cleaned = li.cleanedText.slice(0, TXT_MAX_CHARS);
      return {
        text: cleaned,
        rawText: truncatedRaw,
        charCount: cleaned.length,
        tokenEstimate: Math.ceil(cleaned.length / 4),
        sourceKind: "linkedin_text",
        profile: li.profile,
        warning: li.warnings[0],
      };
    }
    // Plain TXT fallback — keep prior behaviour.
    const text = truncatedRaw;
    return {
      text,
      rawText: truncatedRaw,
      charCount: text.length,
      tokenEstimate: Math.ceil(text.length / 4),
      sourceKind: "txt",
      profile: null,
    };
  }

  throw new Error(`Unsupported resume mime type: ${args.mimeType}`);
}
