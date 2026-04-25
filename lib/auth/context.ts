import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  organizations,
  users,
  accounts,
  accountAssignments,
} from "@/lib/db/schema";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type SessionRole = "admin" | "manager" | "recruiter";

export type Session = {
  orgId: string;
  userId: string;
  email: string;
  role: SessionRole;
};

function isBypass(): boolean {
  return ["1", "true", "yes"].includes(
    (process.env.DEV_BYPASS_AUTH ?? "").toLowerCase(),
  );
}

async function readSessionEmail(): Promise<string | null> {
  if (isBypass()) {
    return (
      process.env.DEV_BYPASS_EMAIL ??
      process.env.SEED_USER_EMAIL ??
      "demo@example.com"
    );
  }
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

export async function getSession(): Promise<Session | null> {
  const email = await readSessionEmail();
  if (!email) return null;

  const existing = await db
    .select({ id: users.id, orgId: users.orgId, role: users.role })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing[0]) {
    return {
      orgId: existing[0].orgId,
      userId: existing[0].id,
      email,
      role: existing[0].role as SessionRole,
    };
  }

  // First-time login bootstraps a workspace with this user as admin.
  const [org] = await db
    .insert(organizations)
    .values({ name: `${email}'s workspace` })
    .returning({ id: organizations.id });
  const [u] = await db
    .insert(users)
    .values({ email, orgId: org.id, role: "admin" })
    .returning({ id: users.id });

  // A new workspace also gets a default account so imports have a home.
  await db
    .insert(accounts)
    .values({ orgId: org.id, name: "Default", slug: "default" })
    .onConflictDoNothing();

  return { orgId: org.id, userId: u.id, email, role: "admin" };
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("not authenticated");
  return s;
}

export async function requireAdmin(): Promise<Session> {
  const s = await requireSession();
  if (s.role !== "admin") throw new Error("forbidden");
  return s;
}

/**
 * The set of accounts the current session can access.
 *
 * - admin: every account in their org
 * - manager / recruiter: only accounts they are assigned to
 */
export async function listAccessibleAccounts(session: Session): Promise<
  Array<{ id: string; name: string; slug: string }>
> {
  if (session.role === "admin") {
    return db
      .select({ id: accounts.id, name: accounts.name, slug: accounts.slug })
      .from(accounts)
      .where(eq(accounts.orgId, session.orgId))
      .orderBy(accounts.name);
  }

  return db
    .select({ id: accounts.id, name: accounts.name, slug: accounts.slug })
    .from(accounts)
    .innerJoin(
      accountAssignments,
      eq(accountAssignments.accountId, accounts.id),
    )
    .where(
      and(
        eq(accounts.orgId, session.orgId),
        eq(accountAssignments.userId, session.userId),
      ),
    )
    .orderBy(accounts.name);
}

/**
 * Throws if the session cannot reach the given account. Returns the account
 * row on success so callers don't need a second query.
 */
export async function requireAccountAccess(
  session: Session,
  accountId: string,
): Promise<{
  id: string;
  orgId: string;
  name: string;
  slug: string;
  role: "admin" | "manager" | "recruiter";
}> {
  const [account] = await db
    .select({
      id: accounts.id,
      orgId: accounts.orgId,
      name: accounts.name,
      slug: accounts.slug,
    })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .limit(1);

  if (!account || account.orgId !== session.orgId) {
    throw new Error("account not found");
  }

  if (session.role === "admin") {
    return { ...account, role: "admin" };
  }

  const [assignment] = await db
    .select({ role: accountAssignments.role })
    .from(accountAssignments)
    .where(
      and(
        eq(accountAssignments.accountId, accountId),
        eq(accountAssignments.userId, session.userId),
      ),
    )
    .limit(1);

  if (!assignment) throw new Error("account not accessible");
  return { ...account, role: assignment.role };
}

/** Boolean variant for flagging UI without throwing. */
export async function canAccessAccount(
  session: Session,
  accountId: string,
): Promise<boolean> {
  try {
    await requireAccountAccess(session, accountId);
    return true;
  } catch {
    return false;
  }
}
