import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidates, jobDescriptions } from "@/lib/db/schema";
import { scoreBatch } from "@/lib/scoring/orchestrator";
import { requireOrgAndUser } from "@/lib/org";

export const runtime = "nodejs";
export const maxDuration = 300;

const BodySchema = z.object({
  jobDescriptionId: z.string().uuid(),
  scope: z.enum(["all", "selected"]).default("all"),
  candidateIds: z.array(z.string().uuid()).optional(),
});

export async function POST(req: NextRequest) {
  const { orgId } = await requireOrgAndUser();
  const body = BodySchema.parse(await req.json());

  const [jd] = await db
    .select({ id: jobDescriptions.id, orgId: jobDescriptions.orgId })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, body.jobDescriptionId))
    .limit(1);
  if (!jd || jd.orgId !== orgId) {
    return new NextResponse("not found", { status: 404 });
  }

  let ids: string[] = [];
  if (body.scope === "selected" && body.candidateIds?.length) {
    ids = body.candidateIds;
  } else {
    const rows = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(eq(candidates.orgId, orgId));
    ids = rows.map((r) => r.id);
  }

  const results = await scoreBatch({
    orgId,
    candidateIds: ids,
    jobDescriptionId: body.jobDescriptionId,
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
