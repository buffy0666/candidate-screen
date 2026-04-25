import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  accountCandidates,
  accountCandidateCollaborators,
  users,
  accountAssignments,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const runtime = "nodejs";

const Body = z.object({
  userId: z.string().uuid().nullable(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string; acId: string }> },
) {
  const { accountId, acId } = await params;
  const session = await requireSession();

  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    return new NextResponse("not found", { status: 404 });
  }
  if (account.role === "recruiter") {
    return new NextResponse(
      "only admins or account managers can reassign the primary recruiter",
      { status: 403 },
    );
  }

  const body = Body.parse(await req.json());

  const [link] = await db
    .select()
    .from(accountCandidates)
    .where(
      and(
        eq(accountCandidates.id, acId),
        eq(accountCandidates.accountId, accountId),
      ),
    )
    .limit(1);
  if (!link) return new NextResponse("not found", { status: 404 });

  if (body.userId) {
    const [u] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(and(eq(users.id, body.userId), eq(users.orgId, session.orgId)))
      .limit(1);
    if (!u) {
      return new NextResponse("user not in workspace", { status: 400 });
    }
    // Only a member of this account (or an admin) can be made primary.
    if (u.role !== "admin") {
      const [assign] = await db
        .select({ role: accountAssignments.role })
        .from(accountAssignments)
        .where(
          and(
            eq(accountAssignments.accountId, accountId),
            eq(accountAssignments.userId, body.userId),
          ),
        )
        .limit(1);
      if (!assign) {
        return new NextResponse(
          "user is not a member of this account",
          { status: 400 },
        );
      }
    }
  }

  await db
    .update(accountCandidates)
    .set({ primaryRecruiterId: body.userId, updatedAt: new Date() })
    .where(eq(accountCandidates.id, link.id));

  // If the new primary was also a collaborator, drop the redundant row so
  // there's a single "primary + collaborators" source of truth.
  if (body.userId) {
    await db
      .delete(accountCandidateCollaborators)
      .where(
        and(
          eq(accountCandidateCollaborators.accountCandidateId, link.id),
          eq(accountCandidateCollaborators.userId, body.userId),
        ),
      );
  }

  return NextResponse.json({ ok: true });
}
