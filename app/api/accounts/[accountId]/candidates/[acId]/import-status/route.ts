import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { accountCandidates } from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";

const BodySchema = z.object({
  importStatus: z.enum(["complete", "needs_qc", "needs_update"]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string; acId: string }> },
) {
  const { accountId, acId } = await params;
  const session = await requireSession();
  try {
    await requireAccountAccess(session, accountId);
  } catch {
    return new NextResponse("not found", { status: 404 });
  }

  const body = BodySchema.parse(await req.json());

  const [updated] = await db
    .update(accountCandidates)
    .set({ importStatus: body.importStatus, updatedAt: new Date() })
    .where(
      and(
        eq(accountCandidates.id, acId),
        eq(accountCandidates.accountId, accountId),
      ),
    )
    .returning({ id: accountCandidates.id, importStatus: accountCandidates.importStatus });

  if (!updated) return new NextResponse("not found", { status: 404 });
  return NextResponse.json(updated);
}
