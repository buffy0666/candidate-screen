import Link from "next/link";
import { eq, desc, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidates,
  accountCandidates,
} from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { ImportStatusPill } from "@/components/ImportStatusPill";
import type { ImportStatusValue } from "@/lib/import/commit";

export const dynamic = "force-dynamic";

export default async function RepositoryPage() {
  const session = await requireAdmin();

  const rows = await db
    .select({
      id: candidates.id,
      fullName: candidates.fullName,
      email: candidates.email,
      currentTitle: candidates.currentTitle,
      location: candidates.location,
      createdAt: candidates.createdAt,
      accountCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${accountCandidates}
        WHERE ${accountCandidates.candidateId} = ${candidates.id}
      )`,
      // Worst import status across this candidate's account links. Sort key
      // is needs_update > needs_qc > complete so a single bad link surfaces.
      worstImportStatus: sql<ImportStatusValue | null>`(
        SELECT ${accountCandidates.importStatus} FROM ${accountCandidates}
        WHERE ${accountCandidates.candidateId} = ${candidates.id}
        ORDER BY CASE ${accountCandidates.importStatus}
          WHEN 'needs_update' THEN 0
          WHEN 'needs_qc' THEN 1
          ELSE 2
        END
        LIMIT 1
      )`,
    })
    .from(candidates)
    .where(eq(candidates.orgId, session.orgId))
    .orderBy(desc(candidates.createdAt))
    .limit(500);

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Repository</h1>
        <p className="mt-1 text-sm text-slate-600">
          The canonical record of every candidate in your workspace. Each
          candidate may be linked to one or more accounts.
        </p>

        <div className="mt-6 overflow-hidden rounded-lg border bg-white">
          <table className="min-w-full divide-y text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Location</th>
                <th className="px-4 py-2">Email</th>
                <th className="px-4 py-2">Accounts</th>
                <th className="px-4 py-2">Import status</th>
                <th className="px-4 py-2">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link
                      href={`/repository/${c.id}`}
                      className="text-blue-700"
                    >
                      {c.fullName ?? "(no name)"}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{c.currentTitle ?? "—"}</td>
                  <td className="px-4 py-2">{c.location ?? "—"}</td>
                  <td className="px-4 py-2">{c.email ?? "—"}</td>
                  <td className="px-4 py-2">{c.accountCount}</td>
                  <td className="px-4 py-2">
                    {c.worstImportStatus ? (
                      <ImportStatusPill value={c.worstImportStatus} />
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-500">
                    {c.createdAt.toISOString().slice(0, 10)}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No candidates yet. Imports under any account populate this list.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
