import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";

export const runtime = "nodejs";

const PatchBody = z.object({
  role: z.enum(["admin", "manager", "recruiter"]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;
  const session = await requireAdmin();
  const body = PatchBody.parse(await req.json());

  // Don't let an admin demote themselves out of admin in their own
  // workspace — that's almost always a mistake.
  if (userId === session.userId && body.role !== "admin") {
    return new NextResponse(
      "you cannot demote yourself; ask another admin to do this",
      { status: 400 },
    );
  }

  const [target] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, session.orgId)))
    .limit(1);
  if (!target) {
    return new NextResponse("not found", { status: 404 });
  }

  await db
    .update(users)
    .set({ role: body.role, updatedAt: new Date() })
    .where(eq(users.id, userId));

  return NextResponse.json({ ok: true });
}
