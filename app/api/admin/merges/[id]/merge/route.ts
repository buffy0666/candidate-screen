import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidateMergeSuggestions } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { mergeCandidates } from "@/lib/merge/candidates";

export const runtime = "nodejs";

const Body = z.object({
  keepId: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await requireAdmin();
  const body = Body.parse(await req.json());

  const [sug] = await db
    .select()
    .from(candidateMergeSuggestions)
    .where(
      and(
        eq(candidateMergeSuggestions.id, id),
        eq(candidateMergeSuggestions.orgId, session.orgId),
      ),
    )
    .limit(1);
  if (!sug) return new NextResponse("not found", { status: 404 });
  if (sug.status !== "open") {
    return new NextResponse(`already ${sug.status}`, { status: 409 });
  }

  if (body.keepId !== sug.candidateAId && body.keepId !== sug.candidateBId) {
    return new NextResponse(
      "keepId must be one of the suggestion's candidate pair",
      { status: 400 },
    );
  }
  const dropId =
    body.keepId === sug.candidateAId ? sug.candidateBId : sug.candidateAId;

  try {
    const result = await mergeCandidates({
      orgId: session.orgId,
      keepId: body.keepId,
      dropId,
      suggestionId: id,
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new NextResponse(`merge failed: ${message}`, { status: 500 });
  }
}
