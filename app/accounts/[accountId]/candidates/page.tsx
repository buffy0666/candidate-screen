import Link from "next/link";
import { eq, desc, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  accountCandidates,
  candidates,
  users,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

const STATUS_CLASS: Record<string, string> = {
  new: "bg-slate-100 text-slate-700",
  sourced: "bg-blue-100 text-blue-800",
  screening: "bg-amber-100 text-amber-800",
  submitted: "bg-violet-100 text-violet-800",
  placed: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  archived: "bg-slate-100 text-slate-500",
};

export default async function AccountCandidatesPage({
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

  const recruiterAlias = users;

  const rows = await db
    .select({
      acId: accountCandidates.id,
      candidateId: candidates.id,
      fullName: candidates.fullName,
      currentTitle: candidates.currentTitle,
      location: candidates.location,
      email: candidates.email,
      yearsExperience: candidates.yearsExperience,
      status: accountCandidates.status,
      outreachState: accountCandidates.outreachState,
      submissionState: accountCandidates.submissionState,
      recruiterEmail: recruiterAlias.email,
    })
    .from(accountCandidates)
    .innerJoin(candidates, eq(candidates.id, accountCandidates.candidateId))
    .leftJoin(
      recruiterAlias,
      eq(recruiterAlias.id, accountCandidates.primaryRecruiterId),
    )
    .where(eq(accountCandidates.accountId, accountId))
    .orderBy(desc(accountCandidates.createdAt))
    .limit(500);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(accountCandidates)
    .where(eq(accountCandidates.accountId, accountId));

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Candidates</h1>
            <p className="text-sm text-slate-600">
              {count} in {account.name}
            </p>
          </div>
          <Link
            href={`/accounts/${accountId}/imports/new`}
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
          >
            Import CSV / XLSX
          </Link>
        </div>

        <div className="overflow-hidden rounded-lg border bg-white">
          <table className="min-w-full divide-y text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Location</th>
                <th className="px-4 py-2">Years</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Recruiter</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((c) => (
                <tr key={c.acId} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link
                      className="text-blue-700"
                      href={`/accounts/${accountId}/candidates/${c.acId}`}
                    >
                      {c.fullName ?? "(no name)"}
                    </Link>
                    {c.email && (
                      <div className="text-xs text-slate-500">{c.email}</div>
                    )}
                  </td>
                  <td className="px-4 py-2">{c.currentTitle ?? "—"}</td>
                  <td className="px-4 py-2">{c.location ?? "—"}</td>
                  <td className="px-4 py-2">{c.yearsExperience ?? "—"}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${
                        STATUS_CLASS[c.status] ?? "bg-slate-100"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    {c.recruiterEmail ?? "—"}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No candidates in this account yet. Import a CSV to start.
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
