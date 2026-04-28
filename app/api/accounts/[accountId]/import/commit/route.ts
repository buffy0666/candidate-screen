import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { commitImport } from "@/lib/import/commit";
import { CANONICAL_FIELDS } from "@/lib/import/columnMap";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";

const BodySchema = z.object({
  filename: z.string(),
  columnMap: z.record(z.enum(CANONICAL_FIELDS)),
  rows: z.array(z.record(z.string())),
  importStatus: z.enum(["complete", "needs_qc", "needs_update"]).optional(),
});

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

  const body = BodySchema.parse(await req.json());

  const result = await commitImport({
    orgId: session.orgId,
    accountId,
    uploadedBy: session.userId,
    filename: body.filename,
    columnMap: body.columnMap,
    rows: body.rows,
    importStatus: body.importStatus,
  });

  return NextResponse.json(result);
}
