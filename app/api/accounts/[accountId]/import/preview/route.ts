import { NextResponse, type NextRequest } from "next/server";
import { parseCsv } from "@/lib/parsing/csv";
import { parseXlsx } from "@/lib/parsing/xlsx";
import { autoMapHeaders } from "@/lib/import/columnMap";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";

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
  const file = form.get("file");
  if (!(file instanceof File)) {
    return new NextResponse("missing file", { status: 400 });
  }

  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());

  let table;
  if (name.endsWith(".csv") || file.type.includes("csv")) {
    table = parseCsv(new TextDecoder().decode(bytes));
  } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    table = parseXlsx(bytes);
  } else {
    return new NextResponse("unsupported file type", { status: 400 });
  }

  return NextResponse.json({
    headers: table.headers,
    rows: table.rows.slice(0, 2000),
    suggestedMap: autoMapHeaders(table.headers),
  });
}
