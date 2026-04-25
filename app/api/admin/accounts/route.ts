import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";

export const runtime = "nodejs";

const BodySchema = z.object({
  name: z.string().min(1).max(120),
  slug: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits, and dashes only"),
  domain: z.string().max(120).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  const body = BodySchema.parse(await req.json());

  try {
    const [row] = await db
      .insert(accounts)
      .values({
        orgId: session.orgId,
        name: body.name,
        slug: body.slug,
        domain: body.domain ?? null,
      })
      .returning({ id: accounts.id });
    return NextResponse.json({ id: row.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("accounts_org_slug")) {
      return new NextResponse("an account with that slug already exists", {
        status: 409,
      });
    }
    throw err;
  }
}
