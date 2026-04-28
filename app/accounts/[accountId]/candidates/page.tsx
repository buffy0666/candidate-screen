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
import { ImportStatusPill } from "@/components/ImportStatusPill";
import type { ImportStatusValue } from "@/lib/import/commit";

export const dynamic = "force-dynamic";

const STATUS_CLASS: Record<string, string> = {
  new: "bg-slate-100 text-slate-700 border-slate-200",
  sourced: "bg-blue-50 text-blue-700 border-blue-100",
  screening: "bg-amber-50 text-amber-800 border-amber-100",
  submitted: "bg-violet-50 text-violet-700 border-violet-100",
  placed: "bg-emerald-50 text-emerald-700 border-emerald-100",
  rejected: "bg-rose-50 text-rose-700 border-rose-100",
  archived: "bg-slate-50 text-slate-500 border-slate-200",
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
      importStatus: accountCandidates.importStatus,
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
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              {account.name}
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Candidates
            </h1>
            <p className="text-sm text-slate-600">
              {count} {count === 1 ? "candidate" : "candidates"} linked to this
              account.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/accounts/${accountId}/imports/new`}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              Import candidates
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Title</th>
                <th className="px-5 py-3">Location</th>
                <th className="px-5 py-3">Years</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Import status</th>
                <th className="px-5 py-3">Recruiter</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((c) => (
                <tr key={c.acId} className="transition hover:bg-slate-50/60">
                  <td className="px-5 py-3">
                    <Link
                      className="font-medium text-slate-900 hover:text-slate-700"
                      href={`/accounts/${accountId}/candidates/${c.acId}`}
                    >
                      {c.fullName ?? "(no name)"}
                    </Link>
                    {c.email && (
                      <div className="text-xs text-slate-500">{c.email}</div>
                    )}
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {c.currentTitle ?? "—"}
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {c.location ?? "—"}
                  </td>
                  <td className="px-5 py-3 tabular-nums text-slate-700">
                    {c.yearsExperience ?? "—"}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                        STATUS_CLASS[c.status] ??
                        "bg-slate-50 text-slate-600 border-slate-200"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <ImportStatusPill value={c.importStatus as ImportStatusValue} />
                  </td>
                  <td className="px-5 py-3 text-slate-600">
                    {c.recruiterEmail ?? "—"}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    No candidates in this account yet.{" "}
                    <Link
                      href={`/accounts/${accountId}/imports/new`}
                      className="font-medium text-slate-800 underline-offset-2 hover:underline"
                    >
                      Import candidates
                    </Link>{" "}
                    to get started.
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
