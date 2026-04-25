import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

export type HtmlExtractResult = {
  text: string;
  charCount: number;
  tokenEstimate: number;
  warning?: string;
};

const MAX_CHARS = 120_000;

export function extractHtmlText(html: string): HtmlExtractResult {
  const dom = new JSDOM(html, { url: "https://local/resume.html" });
  let text = "";
  try {
    const reader = new Readability(dom.window.document);
    const article = reader.parse();
    text = article?.textContent ?? "";
  } catch {
    text = "";
  }
  if (!text || text.length < 100) {
    text = dom.window.document.body?.textContent ?? "";
  }
  const cleaned = text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
  return {
    text: cleaned,
    charCount: cleaned.length,
    tokenEstimate: Math.ceil(cleaned.length / 4),
    warning:
      cleaned.length < 200
        ? "Extracted HTML yielded very little text."
        : undefined,
  };
}
