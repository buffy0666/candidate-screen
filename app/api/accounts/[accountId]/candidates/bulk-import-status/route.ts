import { NextResponse, type NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireAccountAccess, requireSession } from "@/lib/auth/context";
import { db } from "@/lib/db/client";
import { accountCandidates } from "@/lib/db/schema";

export const runtime = "nodejs";

const BodySchema = z.object({
  acIds: z.array(z.string().uuid()).min(1).max(200),
  importStatus: z.enum(["complete", "needs_qc", "needs_update"]),
});

export async function PATCH(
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

  const updated = await db
    .update(accountCandidates)
    .set({ importStatus: body.importStatus, updatedAt: new Date() })
    .where(
      and(
        eq(accountCandidates.accountId, accountId),
        inArray(accountCandidates.id, body.acIds),
      ),
    )
    .returning({ id: accountCandidates.id });

  return NextResponse.json({ updatedCount: updated.length });
}
