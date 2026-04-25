import Link from "next/link";
import { eq, and, notInArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  accounts,
  accountAssignments,
  users,
} from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { AccountAssignmentsForm } from "@/components/admin/AccountAssignmentsForm";
import { AccountEditForm } from "@/components/admin/AccountEditForm";

export const dynamic = "force-dynamic";

export default async function AdminAccountDetail({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const session = await requireAdmin();

  const [account] = await db
    .select()
    .from(accounts)
    .where(
      and(eq(accounts.id, accountId), eq(accounts.orgId, session.orgId)),
    )
    .limit(1);
  if (!account) notFound();

  const members = await db
    .select({
      userId: users.id,
      email: users.email,
      role: accountAssignments.role,
    })
    .from(accountAssignments)
    .innerJoin(users, eq(users.id, accountAssignments.userId))
    .where(eq(accountAssignments.accountId, accountId));

  const assignedIds = members.map((m) => m.userId);
  const candidatesQuery = db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .where(
      assignedIds.length
        ? and(
            eq(users.orgId, session.orgId),
            notInArray(users.id, assignedIds),
          )
        : eq(users.orgId, session.orgId),
    );
  const candidatesAll = await candidatesQuery;
  // Admins implicitly see every account, no need to assign them.
  const candidates = candidatesAll
    .filter((u) => u.role !== "admin")
    .map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role as "admin" | "manager" | "recruiter",
    }));

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <Link href="/admin/accounts" className="text-sm text-blue-700">
          ← All accounts
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{account.name}</h1>
        <p className="text-sm text-slate-600">
          /{account.slug} · {account.domain ?? "no domain"}
        </p>

        <section className="mt-6 rounded-lg border bg-white p-4">
          <h2 className="text-lg font-medium">Details</h2>
          <p className="text-sm text-slate-600">
            Rename the account, change its slug, or attach a domain and
            internal notes.
          </p>
          <div className="mt-3">
            <AccountEditForm
              account={{
                id: account.id,
                name: account.name,
                slug: account.slug,
                domain: account.domain,
                notes: account.notes,
              }}
            />
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-medium">Members</h2>
          <p className="text-sm text-slate-600">
            Managers and recruiters assigned to this account see only this
            account&apos;s candidates, JDs, and assessments.
          </p>
          <div className="mt-3">
            <AccountAssignmentsForm
              accountId={account.id}
              members={members.map((m) => ({
                userId: m.userId,
                email: m.email,
                role: m.role as "manager" | "recruiter",
              }))}
              candidates={candidates}
            />
          </div>
        </section>

        <p className="mt-8 text-sm">
          <Link
            href={`/accounts/${account.id}`}
            className="text-blue-700"
          >
            Open this account&apos;s workflow →
          </Link>
        </p>
      </main>
    </>
  );
}
