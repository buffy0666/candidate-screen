import Link from "next/link";
import { eq, desc, and, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  accountCandidates,
  importBatches,
  jobDescriptions,
  assessments,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AccountHome({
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

  const [{ candidateCount }] = await db
    .select({ candidateCount: sql<number>`count(*)::int` })
    .from(accountCandidates)
    .where(eq(accountCandidates.accountId, accountId));

  const recentImports = await db
    .select({
      id: importBatches.id,
      filename: importBatches.filename,
      rowCount: importBatches.rowCount,
      status: importBatches.status,
      createdAt: importBatches.createdAt,
    })
    .from(importBatches)
    .where(eq(importBatches.accountId, accountId))
    .orderBy(desc(importBatches.createdAt))
    .limit(5);

  const jds = await db
    .select({
      id: jobDescriptions.id,
      title: jobDescriptions.title,
      company: jobDescriptions.company,
      createdAt: jobDescriptions.createdAt,
    })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.accountId, accountId))
    .orderBy(desc(jobDescriptions.createdAt))
    .limit(5);

  const recentAssessments = await db
    .select({
      id: assessments.id,
      label: assessments.label,
      score: assessments.score,
      createdAt: assessments.createdAt,
      jdTitle: jobDescriptions.title,
      jdId: jobDescriptions.id,
    })
    .from(assessments)
    .innerJoin(
      jobDescriptions,
      eq(assessments.jobDescriptionId, jobDescriptions.id),
    )
    .where(eq(assessments.accountId, accountId))
    .orderBy(desc(assessments.createdAt))
    .limit(5);

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-2xl font-semibold">{account.name}</h1>
        <p className="text-sm text-slate-600">
          /{account.slug} · {account.role}
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Link
            href={`/accounts/${accountId}/candidates`}
            className="rounded-lg border bg-white p-4 hover:shadow"
          >
            <div className="text-2xl font-semibold">{candidateCount}</div>
            <div className="text-sm text-slate-500">Candidates</div>
          </Link>
          <Link
            href={`/accounts/${accountId}/imports/new`}
            className="rounded-lg border bg-white p-4 hover:shadow"
          >
            <div className="font-medium">Import CSV / XLSX →</div>
            <div className="text-sm text-slate-500">Add candidates</div>
          </Link>
          <Link
            href={`/accounts/${accountId}/jds/new`}
            className="rounded-lg border bg-white p-4 hover:shadow"
          >
            <div className="font-medium">New job description →</div>
            <div className="text-sm text-slate-500">For scoring</div>
          </Link>
        </div>

        <section className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Recent imports</h2>
              <Link
                href={`/accounts/${accountId}/imports`}
                className="text-sm text-blue-700"
              >
                See all
              </Link>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {recentImports.map((b) => (
                <li key={b.id} className="flex justify-between">
                  <span className="truncate">{b.filename}</span>
                  <span className="text-slate-500">{b.rowCount} rows</span>
                </li>
              ))}
              {!recentImports.length && (
                <li className="text-slate-500">No imports yet.</li>
              )}
            </ul>
          </div>

          <div className="rounded-lg border bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Job descriptions</h2>
              <Link
                href={`/accounts/${accountId}/jds`}
                className="text-sm text-blue-700"
              >
                See all
              </Link>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {jds.map((j) => (
                <li key={j.id} className="flex justify-between gap-3">
                  <Link
                    href={`/accounts/${accountId}/jds/${j.id}`}
                    className="truncate text-blue-700"
                  >
                    {j.title}
                  </Link>
                  <span className="shrink-0 text-slate-500">
                    {j.company ?? "—"}
                  </span>
                </li>
              ))}
              {!jds.length && (
                <li className="text-slate-500">No JDs yet.</li>
              )}
            </ul>
          </div>
        </section>

        {recentAssessments.length > 0 && (
          <section className="mt-6 rounded-lg border bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Recent assessments</h2>
              <Link
                href={`/accounts/${accountId}/assessments`}
                className="text-sm text-blue-700"
              >
                See all
              </Link>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {recentAssessments.map((a) => (
                <li key={a.id} className="flex items-center justify-between">
                  <Link
                    href={`/accounts/${accountId}/assessments/${a.jdId}`}
                    className="truncate text-blue-700"
                  >
                    {a.jdTitle}
                  </Link>
                  <span className="text-slate-500">
                    {a.label ?? "—"} · {a.score ?? "—"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Discreet hint for users with read-only collaborator access. */}
        {account.role !== "admin" && account.role !== "manager" && (
          <p className="mt-8 text-xs text-slate-500">
            You have access to {account.name} as a recruiter. Reach out to a
            manager or admin to extend your scope.
          </p>
        )}
      </main>
    </>
  );
}
