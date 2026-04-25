import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  jobDescriptions,
  accountCandidates,
} from "@/lib/db/schema";
import { scoreBatch } from "@/lib/scoring/orchestrator";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";
export const maxDuration = 300;

const BodySchema = z.object({
  jobDescriptionId: z.string().uuid(),
  scope: z.enum(["all", "selected"]).default("all"),
  candidateIds: z.array(z.string().uuid()).optional(),
  importBatchId: z.string().uuid().optional(),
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

  const [jd] = await db
    .select({
      id: jobDescriptions.id,
      accountId: jobDescriptions.accountId,
    })
    .from(jobDescriptions)
    .where(
      and(
        eq(jobDescriptions.id, body.jobDescriptionId),
        eq(jobDescriptions.accountId, accountId),
      ),
    )
    .limit(1);
  if (!jd) {
    return new NextResponse("not found", { status: 404 });
  }

  let ids: string[] = [];
  if (body.scope === "selected" && body.candidateIds?.length) {
    // Limit to candidates that are actually linked to this account.
    const linked = await db
      .select({ id: accountCandidates.candidateId })
      .from(accountCandidates)
      .where(eq(accountCandidates.accountId, accountId));
    const allowed = new Set(linked.map((r) => r.id));
    ids = body.candidateIds.filter((id) => allowed.has(id));
  } else {
    const rows = await db
      .select({ id: accountCandidates.candidateId })
      .from(accountCandidates)
      .where(eq(accountCandidates.accountId, accountId));
    ids = rows.map((r) => r.id);
  }

  const results = await scoreBatch({
    orgId: session.orgId,
    accountId,
    candidateIds: ids,
    jobDescriptionId: body.jobDescriptionId,
    importBatchId: body.importBatchId,
  });

  const errors = results.filter((r): r is { candidateId: string; error: string } =>
    "error" in r && typeof r.error === "string",
  );
  return NextResponse.json({
    scored: results.length - errors.length,
    errors: errors.length,
    errorDetails: errors.slice(0, 20),
  });
}
