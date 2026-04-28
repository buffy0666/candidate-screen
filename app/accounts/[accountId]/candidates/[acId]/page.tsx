import Link from "next/link";
import { eq, desc, and, or } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  accountCandidates,
  accountCandidateCollaborators,
  accountAssignments,
  candidates,
  resumes,
  assessments,
  jobDescriptions,
  users,
} from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { ResumeUpload } from "@/components/ResumeUpload";
import { ResumeCards } from "@/components/ResumeCards";
import { CollaboratorsForm } from "@/components/CollaboratorsForm";
import { ImportStatusSelect } from "@/components/ImportStatusSelect";
import { CandidateFieldsEditor } from "@/components/CandidateFieldsEditor";
import type { ImportStatusValue } from "@/lib/import/commit";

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
    })
    .from(accountCandidates)
    .innerJoin(candidates, eq(candidates.id, accountCandidates.candidateId))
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

  const collaboratorRows = await db
    .select({
      userId: accountCandidateCollaborators.userId,
      email: users.email,
    })
    .from(accountCandidateCollaborators)
    .innerJoin(users, eq(users.id, accountCandidateCollaborators.userId))
    .where(eq(accountCandidateCollaborators.accountCandidateId, ac.id));

  // Everyone who can be the primary or a collaborator on this account:
  // admins in the org plus users explicitly assigned to this account.
  const memberRows = await db
    .select({
      userId: users.id,
      email: users.email,
      role: users.role,
      assignRole: accountAssignments.role,
    })
    .from(users)
    .leftJoin(
      accountAssignments,
      and(
        eq(accountAssignments.userId, users.id),
        eq(accountAssignments.accountId, accountId),
      ),
    )
    .where(
      and(
        eq(users.orgId, session.orgId),
        or(
          eq(users.role, "admin"),
          eq(accountAssignments.accountId, accountId),
        ),
      ),
    );

  const members = memberRows.map((m) => ({
    userId: m.userId,
    email: m.email,
    role: (m.role === "admin"
      ? "admin"
      : m.assignRole ?? "recruiter") as "admin" | "manager" | "recruiter",
  }));

  const canEditCollaborators =
    account.role === "admin" || account.role === "manager";

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto w-full max-w-[1400px] space-y-6 px-8 py-8">
        {/* ---- Page header ---- */}
        <div>
          <Link
            href={`/accounts/${accountId}/candidates`}
            className="text-sm text-blue-700"
          >
            ← All candidates in {account.name}
          </Link>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">
              {c.fullName ?? "(no name)"}
            </h1>
            <div className="text-base text-slate-600">
              {c.currentTitle ?? "—"}
              <span className="px-2 text-slate-400">·</span>
              {c.location ?? "—"}
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-4 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Email</dt>
              <dd className="mt-0.5">{c.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Phone</dt>
              <dd className="mt-0.5">{c.phone ?? "—"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-500">LinkedIn</dt>
              <dd className="mt-0.5 truncate">
                {c.linkedinUrl ? (
                  <a
                    href={c.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 hover:underline"
                  >
                    {c.linkedinUrl
                      .replace(/^https?:\/\//, "")
                      .replace(/\/$/, "")}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">
                Years experience
              </dt>
              <dd className="mt-0.5">{c.yearsExperience ?? "—"}</dd>
            </div>
          </dl>
          {c.notes && (
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
              {c.notes}
            </p>
          )}
        </div>

        {/* ---- Account context | Recruiter team (side by side) ---- */}
        <div className="grid grid-cols-12 gap-6">
          <section className="col-span-5 rounded-lg border bg-white p-4 text-sm">
            <h2 className="font-medium">Account context</h2>
            <dl className="mt-2 grid grid-cols-3 gap-x-4 gap-y-1.5">
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">
                  Status
                </dt>
                <dd className="mt-0.5">{ac.status}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">
                  Outreach
                </dt>
                <dd className="mt-0.5">{ac.outreachState}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">
                  Submission
                </dt>
                <dd className="mt-0.5">{ac.submissionState}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <div className="text-xs uppercase tracking-wide text-slate-500">
                Import status
              </div>
              <div className="mt-1">
                <ImportStatusSelect
                  accountId={accountId}
                  acId={ac.id}
                  initialValue={ac.importStatus as ImportStatusValue}
                />
              </div>
            </div>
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

          <section className="col-span-7 rounded-lg border bg-white p-4 text-sm">
            <h2 className="font-medium">Recruiter team</h2>
            <p className="mt-1 text-xs text-slate-500">
              One primary recruiter owns this candidate within {account.name}.
              Collaborators are additional recruiters who can see the same
              context without taking over ownership.
            </p>
            <div className="mt-3">
              <CollaboratorsForm
                accountId={accountId}
                acId={ac.id}
                canEdit={canEditCollaborators}
                primaryUserId={ac.primaryRecruiterId}
                members={members}
                collaborators={collaboratorRows}
              />
            </div>
          </section>
        </div>

        {/* ---- Candidate fields (canonical, recruiter-editable) ---- */}
        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Candidate fields</h2>
          <p className="mt-1 text-xs text-slate-500">
            Recruiter edits override parser output and are preserved when newer
            documents are uploaded.
          </p>
          <div className="mt-4">
            <CandidateFieldsEditor
              candidate={{
                id: c.id,
                fullName: c.fullName,
                firstName: c.firstName,
                lastName: c.lastName,
                email: c.email,
                phone: c.phone,
                location: c.location,
                linkedinUrl: c.linkedinUrl,
                currentTitle: c.currentTitle,
                yearsExperience: c.yearsExperience,
                summary: c.summary ?? null,
                notes: c.notes,
                profile: (c.profile as typeof c.profile) ?? null,
              }}
            />
          </div>
        </section>

        {/* ---- Resume / profile (full width — internal grid takes advantage) ---- */}
        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Documents</h2>
          <ResumeUpload
            candidateId={c.id}
            hasCurrentResume={resumeRows.some(
              (r) => r.documentType === "resume" && r.isCurrent,
            )}
          />
          <ResumeCards
            relevantAnchor={c.currentTitle}
            resumes={resumeRows.map((r) => ({
              id: r.id,
              originalFilename: r.originalFilename,
              mimeType: r.mimeType,
              extractionStatus: r.extractionStatus,
              extractionError: r.extractionError,
              charCount: r.charCount,
              tokenEstimate: r.tokenEstimate,
              sourceKind: r.sourceKind,
              profile: r.profile,
              rawText: r.rawText,
              extractedText: r.extractedText,
              canRerun: !r.storagePath.startsWith("local/"),
              documentType: r.documentType,
              isCurrent: r.isCurrent,
              archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
              receivedAt: r.receivedAt ? r.receivedAt.toISOString() : null,
              topic: r.topic,
              fileAvailable: !r.storagePath.startsWith("local/"),
            }))}
          />
        </section>

        {/* ---- Assessments ---- */}
        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Assessments in this account</h2>
          <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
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
