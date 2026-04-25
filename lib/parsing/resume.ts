import { extractPdfText } from "./pdf";
import { extractHtmlText } from "./html";

export type ResumeExtractResult = {
  text: string;
  charCount: number;
  tokenEstimate: number;
  warning?: string;
};

export async function extractResume(args: {
  bytes: Uint8Array | Buffer;
  mimeType: string;
  filename: string;
}): Promise<ResumeExtractResult> {
  const mt = args.mimeType.toLowerCase();
  if (mt.includes("pdf")) {
    return extractPdfText(args.bytes);
  }
  if (mt.includes("html") || args.filename.toLowerCase().endsWith(".html")) {
    const html = Buffer.from(args.bytes).toString("utf8");
    return extractHtmlText(html);
  }
  if (mt.startsWith("text/") || args.filename.toLowerCase().endsWith(".txt")) {
    const text = Buffer.from(args.bytes).toString("utf8").slice(0, 120_000);
    return {
      text,
      charCount: text.length,
      tokenEstimate: Math.ceil(text.length / 4),
    };
  }
  throw new Error(`Unsupported resume mime type: ${args.mimeType}`);
}
