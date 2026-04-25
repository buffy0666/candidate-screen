import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { getProvider } from "@/lib/ai/factory";
import { requireOrgAndUser } from "@/lib/org";

export const runtime = "nodejs";
export const maxDuration = 60;

const BodySchema = z.object({
  title: z.string().min(1),
  company: z.string().nullable(),
  rawText: z.string().min(50),
  source: z.enum(["pasted", "uploaded"]).default("pasted"),
});

export async function POST(req: NextRequest) {
  const { orgId, userId } = await requireOrgAndUser();
  const body = BodySchema.parse(await req.json());

  const provider = await getProvider();
  let parsed = null;
  try {
    const result = await provider.extractJobDescription(body.rawText);
    parsed = result.value;
  } catch (err) {
    console.warn("JD extraction failed — storing JD without parsed fields", err);
  }

  const [row] = await db
    .insert(jobDescriptions)
    .values({
      orgId,
      title: body.title,
      company: body.company,
      rawText: body.rawText,
      source: body.source,
      parsed,
      createdBy: userId,
    })
    .returning({ id: jobDescriptions.id });

  return NextResponse.json({ id: row.id });
}
