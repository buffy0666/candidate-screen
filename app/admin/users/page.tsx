import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users, accountAssignments, accounts } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { UserRoleSelect } from "@/components/admin/UserRoleSelect";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await requireAdmin();

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
      assignmentCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${accountAssignments}
        WHERE ${accountAssignments.userId} = ${users.id}
      )`,
    })
    .from(users)
    .where(eq(users.orgId, session.orgId));

  const assignmentRows = await db
    .select({
      userId: accountAssignments.userId,
      accountId: accounts.id,
      accountName: accounts.name,
      role: accountAssignments.role,
    })
    .from(accountAssignments)
    .innerJoin(accounts, eq(accounts.id, accountAssignments.accountId))
    .where(eq(accounts.orgId, session.orgId));

  const byUser = new Map<string, typeof assignmentRows>();
  for (const a of assignmentRows) {
    const list = byUser.get(a.userId) ?? [];
    list.push(a);
    byUser.set(a.userId, list);
  }

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="mt-1 text-sm text-slate-600">
          New users join the workspace by signing in via magic link. From
          there, set their global role and assign them to one or more
          accounts.
        </p>

        <div className="mt-6 space-y-3">
          {rows.map((u) => (
            <div key={u.id} className="rounded-lg border bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">{u.email}</div>
                  <div className="text-xs text-slate-500">
                    Joined {u.createdAt.toISOString().slice(0, 10)}
                  </div>
                </div>
                {u.id === session.userId ? (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs uppercase text-slate-600">
                    {u.role} (you)
                  </span>
                ) : (
                  <UserRoleSelect
                    userId={u.id}
                    role={u.role as "admin" | "manager" | "recruiter"}
                  />
                )}
              </div>
              {u.role !== "admin" && (
                <div className="mt-3 text-sm">
                  {(byUser.get(u.id) ?? []).length === 0 ? (
                    <p className="text-slate-500">No account assignments.</p>
                  ) : (
                    <ul className="space-y-1">
                      {(byUser.get(u.id) ?? []).map((a) => (
                        <li
                          key={`${u.id}-${a.accountId}`}
                          className="flex items-center justify-between"
                        >
                          <Link
                            href={`/admin/accounts/${a.accountId}`}
                            className="text-blue-700"
                          >
                            {a.accountName}
                          </Link>
                          <span className="text-xs text-slate-500">
                            {a.role}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
          {!rows.length && (
            <p className="text-sm text-slate-500">No users yet.</p>
          )}
        </div>
      </main>
    </>
  );
}
