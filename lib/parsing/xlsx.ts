import * as XLSX from "xlsx";
import type { ParsedTable } from "./csv";

export function parseXlsx(bytes: Uint8Array | ArrayBuffer): ParsedTable {
  const wb = XLSX.read(bytes, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const rows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
    defval: "",
    raw: false,
  });
  const headers = rows.length ? Object.keys(rows[0]).map((h) => h.trim()) : [];
  const normalized = rows.map((r) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      out[k.trim()] = typeof v === "string" ? v.trim() : String(v ?? "");
    }
    return out;
  });
  return { headers, rows: normalized };
}
