import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";

export const runtime = "nodejs";

const PatchBody = z
  .object({
    name: z.string().min(1).max(120).optional(),
    slug: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits, and dashes only")
      .optional(),
    domain: z.string().max(120).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.slug !== undefined ||
      v.domain !== undefined ||
      v.notes !== undefined,
    { message: "provide at least one field to update" },
  );

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const { accountId } = await params;
  const session = await requireAdmin();

  const [existing] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.orgId, session.orgId)))
    .limit(1);
  if (!existing) return new NextResponse("not found", { status: 404 });

  const body = PatchBody.parse(await req.json());

  const updates: Partial<{
    name: string;
    slug: string;
    domain: string | null;
    notes: string | null;
    updatedAt: Date;
  }> = { updatedAt: new Date() };
  if (body.name !== undefined) updates.name = body.name;
  if (body.slug !== undefined) updates.slug = body.slug;
  if (body.domain !== undefined) updates.domain = body.domain;
  if (body.notes !== undefined) updates.notes = body.notes;

  try {
    await db
      .update(accounts)
      .set(updates)
      .where(eq(accounts.id, accountId));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("accounts_org_slug")) {
      return new NextResponse("an account with that slug already exists", {
        status: 409,
      });
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
