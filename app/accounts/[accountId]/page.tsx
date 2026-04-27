import Link from "next/link";
import { eq, desc, sql } from "drizzle-orm";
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

const STATUS_CLASS: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-100",
  completed_with_errors: "bg-amber-50 text-amber-800 border-amber-100",
  running: "bg-blue-50 text-blue-700 border-blue-100",
  pending: "bg-slate-50 text-slate-600 border-slate-200",
  failed: "bg-rose-50 text-rose-700 border-rose-100",
};

function statusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function formatDate(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(d);
}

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

  const [{ jdCount }] = await db
    .select({ jdCount: sql<number>`count(*)::int` })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.accountId, accountId));

  const [{ assessmentCount }] = await db
    .select({ assessmentCount: sql<number>`count(*)::int` })
    .from(assessments)
    .where(eq(assessments.accountId, accountId));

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

  const tiles = [
    {
      label: "Candidates",
      value: candidateCount,
      href: `/accounts/${accountId}/candidates`,
      hint: "View and manage pipeline",
    },
    {
      label: "Job descriptions",
      value: jdCount,
      href: `/accounts/${accountId}/jds`,
      hint: "Targets for scoring",
    },
    {
      label: "Assessments",
      value: assessmentCount,
      href: `/accounts/${accountId}/assessments`,
      hint: "Ranked match runs",
    },
  ];

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-7xl px-6 py-8">
        <header className="overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white shadow-card">
          <div className="flex flex-col gap-6 px-7 py-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Account workspace
              </div>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                {account.name}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                /{account.slug} · signed in as{" "}
                <span className="font-medium text-slate-100">
                  {account.role}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/accounts/${accountId}/imports/new`}
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100"
              >
                Import candidates
              </Link>
              <Link
                href={`/accounts/${accountId}/jds/new`}
                className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                New job description
              </Link>
            </div>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          {tiles.map((t) => (
            <Link
              key={t.label}
              href={t.href}
              className="group rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-card transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-card-hover"
            >
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                {t.label}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <div className="text-3xl font-semibold tracking-tight text-slate-900">
                  {t.value}
                </div>
                <span className="text-xs text-slate-400 group-hover:text-slate-600">
                  →
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{t.hint}</div>
            </Link>
          ))}
        </section>

        <section className="mt-6 grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent imports
                </h2>
                <p className="text-xs text-slate-500">
                  Last batches uploaded into {account.name}
                </p>
              </div>
              <Link
                href={`/accounts/${accountId}/imports`}
                className="text-xs font-semibold text-slate-700 transition hover:text-slate-900"
              >
                See all →
              </Link>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {recentImports.map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">
                      {b.filename}
                    </div>
                    <div className="text-xs text-slate-500">
                      {b.rowCount} rows · {formatDate(b.createdAt)}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                      STATUS_CLASS[b.status] ??
                      "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {statusLabel(b.status)}
                  </span>
                </li>
              ))}
              {!recentImports.length && (
                <li className="px-5 py-8 text-center text-sm text-slate-500">
                  No imports yet.{" "}
                  <Link
                    href={`/accounts/${accountId}/imports/new`}
                    className="font-medium text-slate-800 underline-offset-2 hover:underline"
                  >
                    Import candidates
                  </Link>{" "}
                  to begin.
                </li>
              )}
            </ul>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Job descriptions
                </h2>
                <p className="text-xs text-slate-500">
                  Targets used to rank candidates
                </p>
              </div>
              <Link
                href={`/accounts/${accountId}/jds`}
                className="text-xs font-semibold text-slate-700 transition hover:text-slate-900"
              >
                See all →
              </Link>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {jds.map((j) => (
                <li
                  key={j.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <Link
                    href={`/accounts/${accountId}/jds/${j.id}`}
                    className="min-w-0 truncate font-medium text-slate-800 hover:text-slate-950"
                  >
                    {j.title}
                  </Link>
                  <span className="shrink-0 text-xs text-slate-500">
                    {j.company ?? "—"}
                  </span>
                </li>
              ))}
              {!jds.length && (
                <li className="px-5 py-8 text-center text-sm text-slate-500">
                  No job descriptions yet.
                </li>
              )}
            </ul>
          </div>
        </section>

        {recentAssessments.length > 0 && (
          <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent assessments
                </h2>
                <p className="text-xs text-slate-500">
                  Latest scoring runs across {account.name}
                </p>
              </div>
              <Link
                href={`/accounts/${accountId}/assessments`}
                className="text-xs font-semibold text-slate-700 transition hover:text-slate-900"
              >
                See all →
              </Link>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {recentAssessments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-4 px-5 py-3"
                >
                  <Link
                    href={`/accounts/${accountId}/assessments/${a.jdId}`}
                    className="min-w-0 truncate font-medium text-slate-800 hover:text-slate-950"
                  >
                    {a.jdTitle}
                  </Link>
                  <span className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                      {a.label ?? "—"}
                    </span>
                    <span className="font-medium text-slate-700">
                      {a.score ?? "—"}
                    </span>
                    <span>{formatDate(a.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {account.role !== "admin" && account.role !== "manager" && (
          <p className="mt-6 text-xs text-slate-500">
            You have access to {account.name} as a recruiter. Reach out to a
            manager or admin to extend your scope.
          </p>
        )}
      </main>
    </>
  );
}
