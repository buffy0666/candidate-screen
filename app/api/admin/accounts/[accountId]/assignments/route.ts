import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { accounts, accountAssignments, users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";

export const runtime = "nodejs";

const PostBody = z.object({
  userId: z.string().uuid(),
  role: z.enum(["manager", "recruiter"]),
});

async function ensureAccountInOrg(orgId: string, accountId: string) {
  const [a] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.orgId, orgId)))
    .limit(1);
  return !!a;
}

async function ensureUserInOrg(orgId: string, userId: string) {
  const [u] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)))
    .limit(1);
  return !!u;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const { accountId } = await params;
  const session = await requireAdmin();
  if (!(await ensureAccountInOrg(session.orgId, accountId))) {
    return new NextResponse("not found", { status: 404 });
  }

  const body = PostBody.parse(await req.json());
  if (!(await ensureUserInOrg(session.orgId, body.userId))) {
    return new NextResponse("user not in workspace", { status: 400 });
  }

  await db
    .insert(accountAssignments)
    .values({
      accountId,
      userId: body.userId,
      role: body.role,
    })
    .onConflictDoUpdate({
      target: [accountAssignments.accountId, accountAssignments.userId],
      set: { role: body.role },
    });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const { accountId } = await params;
  const session = await requireAdmin();
  if (!(await ensureAccountInOrg(session.orgId, accountId))) {
    return new NextResponse("not found", { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) return new NextResponse("missing userId", { status: 400 });

  await db
    .delete(accountAssignments)
    .where(
      and(
        eq(accountAssignments.accountId, accountId),
        eq(accountAssignments.userId, userId),
      ),
    );

  return NextResponse.json({ ok: true });
}
