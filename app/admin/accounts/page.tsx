import Link from "next/link";
import { eq, desc, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  accounts,
  accountAssignments,
  accountCandidates,
} from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AdminAccountsPage() {
  const session = await requireAdmin();

  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      slug: accounts.slug,
      domain: accounts.domain,
      createdAt: accounts.createdAt,
      candidateCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${accountCandidates}
        WHERE ${accountCandidates.accountId} = ${accounts.id}
      )`,
      memberCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${accountAssignments}
        WHERE ${accountAssignments.accountId} = ${accounts.id}
      )`,
    })
    .from(accounts)
    .where(eq(accounts.orgId, session.orgId))
    .orderBy(desc(accounts.createdAt));

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Accounts</h1>
          <Link
            href="/admin/accounts/new"
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
          >
            New account
          </Link>
        </div>

        <div className="overflow-hidden rounded-lg border bg-white">
          <table className="min-w-full divide-y text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Slug</th>
                <th className="px-4 py-2">Domain</th>
                <th className="px-4 py-2">Candidates</th>
                <th className="px-4 py-2">Members</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link
                      href={`/accounts/${a.id}`}
                      className="text-blue-700"
                    >
                      {a.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-slate-600">/{a.slug}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {a.domain ?? "—"}
                  </td>
                  <td className="px-4 py-2">{a.candidateCount}</td>
                  <td className="px-4 py-2">{a.memberCount}</td>
                  <td className="px-4 py-2 text-right">
                    <Link
                      href={`/admin/accounts/${a.id}`}
                      className="text-sm text-blue-700"
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No accounts yet. Create one to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-6 text-sm">
          <Link href="/admin/users" className="text-blue-700">
            Manage users and assignments →
          </Link>
        </p>
      </main>
    </>
  );
}
