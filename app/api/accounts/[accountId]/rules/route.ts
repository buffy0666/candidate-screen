import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { scoringRules } from "@/lib/db/schema";
import {
  requireSession,
  requireAccountAccess,
} from "@/lib/auth/context";
import { validateScoringRules } from "@/lib/scoring/rules";

export const runtime = "nodejs";

const BodySchema = z.object({
  methodology: z.string(),
  factors: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      weight: z.number(),
      description: z.string(),
    }),
  ),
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
  const validation = validateScoringRules(body);
  if (!validation.isValid) {
    return new NextResponse(validation.errors.join(" "), { status: 400 });
  }

  await db
    .insert(scoringRules)
    .values({
      orgId: session.orgId,
      accountId,
      methodology: validation.normalized.methodology,
      factors: validation.normalized.factors,
    })
    .onConflictDoUpdate({
      target: scoringRules.accountId,
      set: {
        methodology: validation.normalized.methodology,
        factors: validation.normalized.factors,
        updatedAt: new Date(),
      },
    });

  return NextResponse.json({ ok: true, rules: validation.normalized });
}
