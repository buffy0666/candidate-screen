import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidateMergeSuggestions } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await requireAdmin();

  const [row] = await db
    .select({ id: candidateMergeSuggestions.id, status: candidateMergeSuggestions.status })
    .from(candidateMergeSuggestions)
    .where(
      and(
        eq(candidateMergeSuggestions.id, id),
        eq(candidateMergeSuggestions.orgId, session.orgId),
      ),
    )
    .limit(1);
  if (!row) return new NextResponse("not found", { status: 404 });
  if (row.status !== "open") {
    return new NextResponse(`already ${row.status}`, { status: 409 });
  }

  await db
    .update(candidateMergeSuggestions)
    .set({ status: "dismissed", updatedAt: new Date() })
    .where(eq(candidateMergeSuggestions.id, id));

  return NextResponse.json({ ok: true });
}
