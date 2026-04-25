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

const PostBody = z.object({ userId: z.string().uuid() });

async function loadLink(accountId: string, acId: string) {
  const [link] = await db
    .select({ id: accountCandidates.id })
    .from(accountCandidates)
    .where(
      and(
        eq(accountCandidates.id, acId),
        eq(accountCandidates.accountId, accountId),
      ),
    )
    .limit(1);
  return link ?? null;
}

async function userIsInAccount(orgId: string, accountId: string, userId: string) {
  const [row] = await db
    .select({
      id: users.id,
      role: users.role,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)))
    .limit(1);
  if (!row) return false;
  // Admins have implicit access to every account.
  if (row.role === "admin") return true;
  const [assignment] = await db
    .select({ role: accountAssignments.role })
    .from(accountAssignments)
    .where(
      and(
        eq(accountAssignments.accountId, accountId),
        eq(accountAssignments.userId, userId),
      ),
    )
    .limit(1);
  return !!assignment;
}

export async function POST(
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
  // Recruiters can view but not edit collaborator rosters.
  if (account.role === "recruiter") {
    return new NextResponse(
      "only admins or account managers can change collaborators",
      { status: 403 },
    );
  }

  const link = await loadLink(accountId, acId);
  if (!link) return new NextResponse("not found", { status: 404 });

  const body = PostBody.parse(await req.json());
  if (!(await userIsInAccount(session.orgId, accountId, body.userId))) {
    return new NextResponse(
      "user is not a member of this account",
      { status: 400 },
    );
  }

  // If this user is already the primary, don't also add them as a
  // collaborator — it's redundant.
  const [ac] = await db
    .select({ primaryRecruiterId: accountCandidates.primaryRecruiterId })
    .from(accountCandidates)
    .where(eq(accountCandidates.id, link.id))
    .limit(1);
  if (ac?.primaryRecruiterId === body.userId) {
    return new NextResponse(
      "this user is already the primary recruiter",
      { status: 400 },
    );
  }

  await db
    .insert(accountCandidateCollaborators)
    .values({ accountCandidateId: link.id, userId: body.userId })
    .onConflictDoNothing();

  return NextResponse.json({ ok: true });
}

export async function DELETE(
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
      "only admins or account managers can change collaborators",
      { status: 403 },
    );
  }

  const link = await loadLink(accountId, acId);
  if (!link) return new NextResponse("not found", { status: 404 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) return new NextResponse("missing userId", { status: 400 });

  await db
    .delete(accountCandidateCollaborators)
    .where(
      and(
        eq(accountCandidateCollaborators.accountCandidateId, link.id),
        eq(accountCandidateCollaborators.userId, userId),
      ),
    );

  return NextResponse.json({ ok: true });
}
