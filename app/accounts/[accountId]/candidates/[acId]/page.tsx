import Link from "next/link";
import { eq, desc, and } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  accountCandidates,
  candidates,
  resumes,
  assessments,
  jobDescriptions,
  users,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { ResumeUpload } from "@/components/ResumeUpload";

export const dynamic = "force-dynamic";

export default async function AccountCandidateDetail({
  params,
}: {
  params: Promise<{ accountId: string; acId: string }>;
}) {
  const { accountId, acId } = await params;
  const session = await requireSession();
  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    notFound();
  }

  const [link] = await db
    .select({
      ac: accountCandidates,
      candidate: candidates,
      recruiterEmail: users.email,
    })
    .from(accountCandidates)
    .innerJoin(candidates, eq(candidates.id, accountCandidates.candidateId))
    .leftJoin(users, eq(users.id, accountCandidates.primaryRecruiterId))
    .where(
      and(
        eq(accountCandidates.id, acId),
        eq(accountCandidates.accountId, accountId),
      ),
    )
    .limit(1);
  if (!link) notFound();
  const c = link.candidate;
  const ac = link.ac;

  const resumeRows = await db
    .select()
    .from(resumes)
    .where(eq(resumes.candidateId, c.id))
    .orderBy(desc(resumes.createdAt));

  const assessRows = await db
    .select({
      a: assessments,
      jd: jobDescriptions,
    })
    .from(assessments)
    .leftJoin(jobDescriptions, eq(assessments.jobDescriptionId, jobDescriptions.id))
    .where(
      and(
        eq(assessments.candidateId, c.id),
        eq(assessments.accountId, accountId),
      ),
    )
    .orderBy(desc(assessments.createdAt));

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8">
        <div>
          <Link
            href={`/accounts/${accountId}/candidates`}
            className="text-sm text-blue-700"
          >
            ← All candidates in {account.name}
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">
            {c.fullName ?? "(no name)"}
          </h1>
          <div className="mt-1 text-sm text-slate-600">
            {c.currentTitle ?? "—"} · {c.location ?? "—"}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">Email</dt>
            <dd>{c.email ?? "—"}</dd>
            <dt className="text-slate-500">Phone</dt>
            <dd>{c.phone ?? "—"}</dd>
            <dt className="text-slate-500">LinkedIn</dt>
            <dd>{c.linkedinUrl ?? "—"}</dd>
            <dt className="text-slate-500">Years experience</dt>
            <dd>{c.yearsExperience ?? "—"}</dd>
          </dl>
          {c.notes && (
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
              {c.notes}
            </p>
          )}
        </div>

        <section className="rounded-lg border bg-white p-4 text-sm">
          <h2 className="font-medium">Account context</h2>
          <dl className="mt-2 grid grid-cols-2 gap-2">
            <dt className="text-slate-500">Status</dt>
            <dd>{ac.status}</dd>
            <dt className="text-slate-500">Outreach</dt>
            <dd>{ac.outreachState}</dd>
            <dt className="text-slate-500">Submission</dt>
            <dd>{ac.submissionState}</dd>
            <dt className="text-slate-500">Primary recruiter</dt>
            <dd>{link.recruiterEmail ?? "Unassigned"}</dd>
          </dl>
          {ac.fitSummary && (
            <p className="mt-3 whitespace-pre-wrap text-slate-700">
              {ac.fitSummary}
            </p>
          )}
          {ac.notes && (
            <p className="mt-3 whitespace-pre-wrap text-slate-700">
              <span className="font-medium">Account notes:</span> {ac.notes}
            </p>
          )}
        </section>

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Resume</h2>
          <ResumeUpload candidateId={c.id} />
          <div className="mt-3 space-y-2">
            {resumeRows.map((r) => (
              <div key={r.id} className="rounded border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>{r.originalFilename}</span>
                  <span
                    className={
                      r.extractionStatus === "ok"
                        ? "text-green-700"
                        : r.extractionStatus === "failed"
                          ? "text-red-700"
                          : "text-amber-700"
                    }
                  >
                    {r.extractionStatus}
                  </span>
                </div>
                {r.extractionError && (
                  <p className="mt-1 text-xs text-red-600">{r.extractionError}</p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  {r.charCount ?? 0} chars · ~{r.tokenEstimate ?? 0} tokens
                </p>
              </div>
            ))}
            {!resumeRows.length && (
              <p className="text-sm text-slate-500">No resume uploaded yet.</p>
            )}
          </div>
        </section>

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Assessments in this account</h2>
          <div className="mt-2 space-y-2">
            {assessRows.map(({ a, jd }) => (
              <Link
                key={a.id}
                href={`/accounts/${accountId}/assessments/${a.jobDescriptionId}`}
                className="flex items-center justify-between rounded border p-3 text-sm hover:bg-slate-50"
              >
                <span>{jd?.title ?? "(JD removed)"}</span>
                <span className="text-xs uppercase">
                  {a.label} · {a.score}
                </span>
              </Link>
            ))}
            {!assessRows.length && (
              <p className="text-sm text-slate-500">No assessments yet.</p>
            )}
          </div>
        </section>

        {session.role === "admin" && (
          <p className="text-xs text-slate-500">
            <Link href={`/repository/${c.id}`} className="text-blue-700">
              View this candidate&apos;s repository record
            </Link>{" "}
            to see every account they&apos;re linked to.
          </p>
        )}
      </main>
    </>
  );
}
