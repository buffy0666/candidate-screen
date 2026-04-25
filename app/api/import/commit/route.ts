import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { commitImport } from "@/lib/import/commit";
import { CANONICAL_FIELDS } from "@/lib/import/columnMap";
import { requireOrgAndUser } from "@/lib/org";

export const runtime = "nodejs";

const BodySchema = z.object({
  filename: z.string(),
  columnMap: z.record(z.enum(CANONICAL_FIELDS)),
  rows: z.array(z.record(z.string())),
});

export async function POST(req: NextRequest) {
  const { orgId, userId } = await requireOrgAndUser();
  const body = BodySchema.parse(await req.json());

  const result = await commitImport({
    orgId,
    uploadedBy: userId,
    filename: body.filename,
    columnMap: body.columnMap,
    rows: body.rows,
  });

  return NextResponse.json(result);
}
