import Link from "next/link";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { CandidatesWorkbench, type CandidateWorkbenchRow } from "@/components/CandidatesWorkbench";
import { Nav } from "@/components/Nav";
import { requireAccountAccess, requireSession } from "@/lib/auth/context";
import { db } from "@/lib/db/client";
import { accountCandidates, candidates, resumes, users } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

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
      phone: candidates.phone,
      linkedinUrl: candidates.linkedinUrl,
      yearsExperience: candidates.yearsExperience,
      status: accountCandidates.status,
      outreachState: accountCandidates.outreachState,
      submissionState: accountCandidates.submissionState,
      importStatus: accountCandidates.importStatus,
      recruiterEmail: recruiterAlias.email,
      candidateUpdatedAt: candidates.updatedAt,
      accountCandidateUpdatedAt: accountCandidates.updatedAt,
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

  const candidateIds = Array.from(new Set(rows.map((row) => row.candidateId)));

  const resumeMetaRows = candidateIds.length
    ? await db
        .select({
          candidateId: resumes.candidateId,
          documentType: resumes.documentType,
          isCurrent: resumes.isCurrent,
          extractionStatus: resumes.extractionStatus,
          topic: resumes.topic,
          receivedAt: resumes.receivedAt,
          createdAt: resumes.createdAt,
        })
        .from(resumes)
        .where(inArray(resumes.candidateId, candidateIds))
        .orderBy(desc(resumes.createdAt))
    : [];

  const latestDocByCandidate = new Map<string, (typeof resumeMetaRows)[number]>();
  const currentResumeByCandidate = new Map<string, (typeof resumeMetaRows)[number]>();

  for (const resumeRow of resumeMetaRows) {
    if (!latestDocByCandidate.has(resumeRow.candidateId)) {
      latestDocByCandidate.set(resumeRow.candidateId, resumeRow);
    }
    if (
      resumeRow.documentType === "resume" &&
      resumeRow.isCurrent &&
      !currentResumeByCandidate.has(resumeRow.candidateId)
    ) {
      currentResumeByCandidate.set(resumeRow.candidateId, resumeRow);
    }
  }

  const tableRows: CandidateWorkbenchRow[] = rows.map((row) => {
    const latestDoc = latestDocByCandidate.get(row.candidateId);
    const currentResume = currentResumeByCandidate.get(row.candidateId);
    const latestStamp = [
      row.candidateUpdatedAt,
      row.accountCandidateUpdatedAt,
      latestDoc?.createdAt ?? null,
    ].reduce<Date | null>((latest, value) => {
      if (!value) return latest;
      if (!latest) return value;
      return value > latest ? value : latest;
    }, null);

    return {
      acId: row.acId,
      candidateId: row.candidateId,
      fullName: row.fullName,
      currentTitle: row.currentTitle,
      location: row.location,
      email: row.email,
      phone: row.phone,
      linkedinUrl: row.linkedinUrl,
      yearsExperience: row.yearsExperience,
      status: row.status,
      outreachState: row.outreachState,
      submissionState: row.submissionState,
      importStatus: row.importStatus,
      recruiterEmail: row.recruiterEmail,
      latestDocumentType: latestDoc?.documentType ?? null,
      latestExtractionStatus: latestDoc?.extractionStatus ?? null,
      latestTopic: latestDoc?.topic ?? null,
      latestReceivedAt: latestDoc?.receivedAt ? latestDoc.receivedAt.toISOString() : null,
      hasCurrentResume: Boolean(currentResume),
      lastUpdatedAt: latestStamp ? latestStamp.toISOString() : null,
    };
  });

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

        <CandidatesWorkbench
          accountId={accountId}
          accountName={account.name}
          totalCount={count}
          rows={tableRows}
        />
      </main>
    </>
  );
}
