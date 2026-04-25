import Papa from "papaparse";

export type ParsedTable = {
  headers: string[];
  rows: Record<string, string>[];
};

export function parseCsv(text: string): ParsedTable {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
    transform: (v) => (typeof v === "string" ? v.trim() : v),
  });
  const headers = result.meta.fields ?? [];
  return { headers, rows: result.data };
}
