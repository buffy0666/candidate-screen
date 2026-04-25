import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { getProvider } from "@/lib/ai/factory";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";
export const maxDuration = 60;

const BodySchema = z.object({
  title: z.string().min(1),
  company: z.string().nullable(),
  rawText: z.string().min(50),
  source: z.enum(["pasted", "uploaded"]).default("pasted"),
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
      orgId: session.orgId,
      accountId,
      title: body.title,
      company: body.company,
      rawText: body.rawText,
      source: body.source,
      parsed,
      createdBy: session.userId,
    })
    .returning({ id: jobDescriptions.id });

  return NextResponse.json({ id: row.id });
}
