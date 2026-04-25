import Link from "next/link";
import { eq, desc, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  importBatches,
  importBatchCandidates,
  users,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AccountImportsPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const session = await requireSession();
  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    notFound();
  }

  const rows = await db
    .select({
      id: importBatches.id,
      filename: importBatches.filename,
      rowCount: importBatches.rowCount,
      status: importBatches.status,
      createdAt: importBatches.createdAt,
      uploaderEmail: users.email,
      candidateCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${importBatchCandidates}
        WHERE ${importBatchCandidates.importBatchId} = ${importBatches.id}
      )`,
    })
    .from(importBatches)
    .leftJoin(users, eq(users.id, importBatches.uploadedBy))
    .where(eq(importBatches.accountId, accountId))
    .orderBy(desc(importBatches.createdAt))
    .limit(100);

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Imports</h1>
          <Link
            href={`/accounts/${accountId}/imports/new`}
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
          >
            New import
          </Link>
        </div>
        <div className="overflow-hidden rounded-lg border bg-white">
          <table className="min-w-full divide-y text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">File</th>
                <th className="px-4 py-2">Rows</th>
                <th className="px-4 py-2">Candidates</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Uploaded by</th>
                <th className="px-4 py-2">When</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">{b.filename}</td>
                  <td className="px-4 py-2">{b.rowCount}</td>
                  <td className="px-4 py-2">{b.candidateCount}</td>
                  <td className="px-4 py-2">{b.status}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {b.uploaderEmail ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-slate-500">
                    {b.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No imports yet for this account.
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
