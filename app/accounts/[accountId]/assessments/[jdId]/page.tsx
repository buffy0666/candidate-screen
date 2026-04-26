import { and, desc, eq, inArray, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  assessments,
  candidates,
  jobDescriptions,
  accountCandidates,
  importBatchCandidates,
  resumes,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { AssessmentRefreshPanel } from "@/components/AssessmentRefreshPanel";

export const dynamic = "force-dynamic";

const LABEL_CLASS: Record<string, string> = {
  great: "bg-emerald-100 text-emerald-800",
  good: "bg-green-100 text-green-800",
  fair: "bg-amber-100 text-amber-800",
  poor: "bg-red-100 text-red-800",
};

function toDate(value: Date | string | null | undefined) {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

function toTimestamp(value: Date | string | null | undefined) {
  const date = toDate(value);
  const time = date?.getTime() ?? Number.NaN;
  return Number.isFinite(time) ? time : 0;
}

function formatDateTime(d: Date | string | null | undefined) {
  const date = toDate(d);
  if (!date) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default async function AccountAssessmentsForJob({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string; jdId: string }>;
  searchParams: Promise<{ importId?: string }>;
}) {
  const { accountId, jdId } = await params;
  const { importId } = await searchParams;
  const session = await requireSession();
  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    notFound();
  }

  const [jd] = await db
    .select()
    .from(jobDescriptions)
    .where(
      and(eq(jobDescriptions.id, jdId), eq(jobDescriptions.accountId, accountId)),
    )
    .limit(1);
  if (!jd) notFound();

  const scopedCandidates = importId
    ? await db
        .select({
          candidateId: accountCandidates.candidateId,
          candidateUpdatedAt: candidates.updatedAt,
          accountCandidateUpdatedAt: accountCandidates.updatedAt,
        })
        .from(importBatchCandidates)
        .innerJoin(
          accountCandidates,
          eq(importBatchCandidates.accountCandidateId, accountCandidates.id),
        )
        .innerJoin(candidates, eq(accountCandidates.candidateId, candidates.id))
        .where(
          and(
            eq(importBatchCandidates.importBatchId, importId),
            eq(accountCandidates.accountId, accountId),
          ),
        )
    : await db
        .select({
          candidateId: accountCandidates.candidateId,
          candidateUpdatedAt: candidates.updatedAt,
          accountCandidateUpdatedAt: accountCandidates.updatedAt,
        })
        .from(accountCandidates)
        .innerJoin(candidates, eq(accountCandidates.candidateId, candidates.id))
        .where(eq(accountCandidates.accountId, accountId));

  const scopedCandidateIds = Array.from(
    new Set(scopedCandidates.map((row) => row.candidateId)),
  );

  const latestResumeRows = scopedCandidateIds.length
    ? await db
        .select({
          candidateId: resumes.candidateId,
          latestResumeUpdatedAt: sql<Date | null>`max(${resumes.updatedAt})`,
        })
        .from(resumes)
        .where(inArray(resumes.candidateId, scopedCandidateIds))
        .groupBy(resumes.candidateId)
    : [];

  const latestResumeByCandidate = new Map(
    latestResumeRows.map((row) => [row.candidateId, row.latestResumeUpdatedAt]),
  );

  const conditions = [
    eq(assessments.jobDescriptionId, jdId),
    eq(assessments.accountId, accountId),
  ];
  if (importId) conditions.push(eq(assessments.importBatchId, importId));

  const allAssessmentRows = await db
    .select({
      a: assessments,
      candidate: candidates,
      acId: accountCandidates.id,
    })
    .from(assessments)
    .innerJoin(candidates, eq(assessments.candidateId, candidates.id))
    .leftJoin(
      accountCandidates,
      and(
        eq(accountCandidates.accountId, accountId),
        eq(accountCandidates.candidateId, candidates.id),
      ),
    )
    .where(and(...conditions))
    .orderBy(desc(assessments.updatedAt), desc(assessments.score));

  const latestAssessmentByCandidate = new Map<
    string,
    (typeof allAssessmentRows)[number]
  >();
  for (const row of allAssessmentRows) {
    if (!latestAssessmentByCandidate.has(row.candidate.id)) {
      latestAssessmentByCandidate.set(row.candidate.id, row);
    }
  }

  const rows = Array.from(latestAssessmentByCandidate.values()).sort(
    (left, right) => Number(right.a.score ?? 0) - Number(left.a.score ?? 0),
  );

  const staleCandidateIds = new Set<string>();
  let missingAssessmentCount = 0;

  for (const candidateRow of scopedCandidates) {
    const latestAssessment = latestAssessmentByCandidate.get(
      candidateRow.candidateId,
    );
    if (!latestAssessment) {
      missingAssessmentCount += 1;
      continue;
    }

    const latestResumeUpdatedAt = latestResumeByCandidate.get(
      candidateRow.candidateId,
    );
    const latestSourceTimestamp = Math.max(
      toTimestamp(candidateRow.candidateUpdatedAt),
      toTimestamp(candidateRow.accountCandidateUpdatedAt),
      toTimestamp(latestResumeUpdatedAt),
    );

    if (latestSourceTimestamp > toTimestamp(latestAssessment.a.updatedAt)) {
      staleCandidateIds.add(candidateRow.candidateId);
    }
  }

  const lastRunAt = rows.reduce<Date | string | null>((latest, row) => {
    return toTimestamp(row.a.updatedAt) > toTimestamp(latest)
      ? row.a.updatedAt
      : latest;
  }, null);

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Link
          href={`/accounts/${accountId}/jds/${jd.id}`}
          className="text-sm text-blue-700"
        >
          ← {jd.title}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">
          {importId
            ? "Ranked candidates from this import"
            : "Ranked candidates"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {importId
            ? "Showing only the candidates from the import batch you just assessed."
            : `All candidates assessed in ${account.name} for this JD.`}
        </p>
        {importId && (
          <div className="mt-3">
            <Link
              href={`/accounts/${accountId}/assessments/${jd.id}`}
              className="text-sm text-blue-700 underline"
            >
              See all candidates assessed for this JD
            </Link>
          </div>
        )}
        <div className="mt-6">
          <AssessmentRefreshPanel
            accountId={accountId}
            jobDescriptionId={jd.id}
            importBatchId={importId}
            candidateIds={importId ? scopedCandidateIds : undefined}
            candidateCount={scopedCandidateIds.length}
            assessedCount={rows.length}
            staleCount={staleCandidateIds.size}
            missingCount={missingAssessmentCount}
            lastRunLabel={formatDateTime(lastRunAt)}
          />
        </div>
        <div className="mt-6 space-y-3">
          {rows.map(({ a, candidate, acId }) => (
            <div key={a.id} className="rounded-lg border bg-white p-4">
              <div className="flex items-start justify-between">
                <div>
                  {acId ? (
                    <Link
                      href={`/accounts/${accountId}/candidates/${acId}`}
                      className="text-lg font-medium text-blue-700"
                    >
                      {candidate.fullName ?? "(no name)"}
                    </Link>
                  ) : (
                    <span className="text-lg font-medium text-slate-900">
                      {candidate.fullName ?? "(no name)"}
                    </span>
                  )}
                  <div className="text-sm text-slate-500">
                    {candidate.currentTitle ?? "—"} · {candidate.location ?? "—"}
                  </div>
                  {staleCandidateIds.has(candidate.id) && (
                    <div className="mt-2 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                      New candidate data available
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded px-2 py-0.5 text-xs uppercase ${LABEL_CLASS[a.label ?? "poor"]}`}
                  >
                    {a.label}
                  </span>
                  <span className="text-xl font-semibold">{a.score}</span>
                </div>
              </div>
              {a.reasoningSummary && (
                <p className="mt-2 text-sm text-slate-700">{a.reasoningSummary}</p>
              )}
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <div className="font-medium text-slate-700">Strengths</div>
                  <ul className="mt-1 list-disc pl-5 text-slate-600">
                    {(a.strengths ?? []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-medium text-slate-700">Gaps</div>
                  <ul className="mt-1 list-disc pl-5 text-slate-600">
                    {(a.gaps ?? []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
          {!rows.length && (
            <p className="text-sm text-slate-500">
              No assessments yet. Go back to the JD and run scoring.
            </p>
          )}
        </div>
      </main>
    </>
  );
}
