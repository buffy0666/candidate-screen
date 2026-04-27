import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const OCR_MAX_PAGES = 15;
const OCR_DPI = 300;
const OCR_MAX_CHARS = 120_000;

let availabilityPromise: Promise<boolean> | null = null;

export type OcrPdfResult = {
  text: string;
  charCount: number;
  tokenEstimate: number;
  pageCount: number;
};

export async function hasLocalPdfOcrTools(): Promise<boolean> {
  if (!availabilityPromise) {
    availabilityPromise = (async () => {
      try {
        await execFileAsync("tesseract", ["--version"], { maxBuffer: 1024 * 1024 });
        await execFileAsync("pdftoppm", ["-v"], { maxBuffer: 1024 * 1024 });
        return true;
      } catch {
        return false;
      }
    })();
  }
  return availabilityPromise;
}

export async function ocrPdfText(
  bytes: Uint8Array | Buffer,
): Promise<OcrPdfResult | null> {
  if (!(await hasLocalPdfOcrTools())) return null;

  const dir = await mkdtemp(join(tmpdir(), "candidate-screen-ocr-"));
  const pdfPath = join(dir, "input.pdf");
  const outPrefix = join(dir, "page");

  try {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    await writeFile(pdfPath, buf);

    await execFileAsync(
      "pdftoppm",
      [
        "-png",
        "-r",
        String(OCR_DPI),
        "-f",
        "1",
        "-l",
        String(OCR_MAX_PAGES),
        pdfPath,
        outPrefix,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
    );

    const images = (await readdir(dir))
      .filter((name) => /^page-\d+\.png$/.test(name))
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

    if (!images.length) return null;

    const pageTexts: string[] = [];
    for (const image of images) {
      const { stdout } = await execFileAsync(
        "tesseract",
        [join(dir, image), "stdout", "-l", "eng", "--psm", "6", "quiet"],
        { maxBuffer: 10 * 1024 * 1024 },
      );
      const cleaned = cleanText(stdout ?? "");
      if (cleaned) pageTexts.push(cleaned);
    }

    const text = pageTexts.join("\n\n").slice(0, OCR_MAX_CHARS).trim();
    if (!text) return null;

    return {
      text,
      charCount: text.length,
      tokenEstimate: Math.ceil(text.length / 4),
      pageCount: images.length,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function cleanText(s: string): string {
  return s
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
