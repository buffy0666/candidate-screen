import Link from "next/link";
import { eq, desc, and, or, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import {
  candidates,
  candidateIdentifiers,
  accountCandidates,
  accountCandidateCollaborators,
  accounts,
  users,
  resumes,
  candidateMergeSuggestions,
} from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { ResumeCards } from "@/components/ResumeCards";

export const dynamic = "force-dynamic";

export default async function CanonicalCandidate({
  params,
}: {
  params: Promise<{ candidateId: string }>;
}) {
  const { candidateId } = await params;
  const session = await requireAdmin();

  const [c] = await db
    .select()
    .from(candidates)
    .where(eq(candidates.id, candidateId))
    .limit(1);
  if (!c || c.orgId !== session.orgId) notFound();

  const idents = await db
    .select()
    .from(candidateIdentifiers)
    .where(eq(candidateIdentifiers.candidateId, c.id));

  const links = await db
    .select({
      acId: accountCandidates.id,
      accountId: accounts.id,
      accountName: accounts.name,
      accountSlug: accounts.slug,
      status: accountCandidates.status,
      outreachState: accountCandidates.outreachState,
      submissionState: accountCandidates.submissionState,
      recruiterEmail: users.email,
      createdAt: accountCandidates.createdAt,
    })
    .from(accountCandidates)
    .innerJoin(accounts, eq(accounts.id, accountCandidates.accountId))
    .leftJoin(users, eq(users.id, accountCandidates.primaryRecruiterId))
    .where(eq(accountCandidates.candidateId, c.id))
    .orderBy(desc(accountCandidates.createdAt));

  // Collaborators across every link
  const collabs = links.length
    ? await db
        .select({
          accountCandidateId: accountCandidateCollaborators.accountCandidateId,
          email: users.email,
        })
        .from(accountCandidateCollaborators)
        .innerJoin(users, eq(users.id, accountCandidateCollaborators.userId))
        .where(
          inArray(
            accountCandidateCollaborators.accountCandidateId,
            links.map((l) => l.acId),
          ),
        )
    : [];
  const collabsByLink = new Map<string, string[]>();
  for (const co of collabs) {
    const list = collabsByLink.get(co.accountCandidateId) ?? [];
    list.push(co.email);
    collabsByLink.set(co.accountCandidateId, list);
  }

  const resumeRows = await db
    .select()
    .from(resumes)
    .where(eq(resumes.candidateId, c.id))
    .orderBy(desc(resumes.createdAt));

  const merges = await db
    .select()
    .from(candidateMergeSuggestions)
    .where(
      and(
        eq(candidateMergeSuggestions.orgId, c.orgId),
        or(
          eq(candidateMergeSuggestions.candidateAId, c.id),
          eq(candidateMergeSuggestions.candidateBId, c.id),
        ),
      ),
    );

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto w-full max-w-[1400px] space-y-6 px-8 py-8">
        <div>
          <Link href="/repository" className="text-sm text-blue-700">
            ← Repository
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">
            {c.fullName ?? "(no name)"}
          </h1>
          <div className="mt-1 text-sm text-slate-600">
            {c.currentTitle ?? "—"} · {c.location ?? "—"}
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

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Identifiers ({idents.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {idents.map((i) => (
              <li key={i.id} className="flex justify-between">
                <span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs uppercase text-slate-600">
                    {i.kind}
                  </span>{" "}
                  {i.value}
                </span>
                <span className="text-xs text-slate-400">{i.source}</span>
              </li>
            ))}
            {!idents.length && (
              <li className="text-slate-500">
                No identifiers recorded yet.
              </li>
            )}
          </ul>
        </section>

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Linked accounts ({links.length})</h2>
          <p className="text-xs text-slate-500">
            Each link represents this candidate&apos;s relationship with a
            specific client account, including who owns it and the current
            workflow status.
          </p>
          <div className="mt-3 space-y-2 text-sm">
            {links.map((l) => (
              <Link
                key={l.acId}
                href={`/accounts/${l.accountId}/candidates/${l.acId}`}
                className="block rounded border p-3 hover:bg-slate-50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{l.accountName}</span>
                  <span className="text-xs text-slate-500">
                    {l.status} · {l.outreachState}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  Primary recruiter: {l.recruiterEmail ?? "Unassigned"}
                </div>
                {(collabsByLink.get(l.acId) ?? []).length > 0 && (
                  <div className="mt-0.5 text-xs text-slate-500">
                    Collaborators: {(collabsByLink.get(l.acId) ?? []).join(", ")}
                  </div>
                )}
              </Link>
            ))}
            {!links.length && (
              <p className="text-slate-500">
                Not linked to any account yet.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Resumes ({resumeRows.length})</h2>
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

        {merges.length > 0 && (
          <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium text-amber-900">
                Merge suggestions ({merges.length})
              </h2>
              <Link
                href="/admin/merges"
                className="text-xs text-amber-900 underline"
              >
                Review queue →
              </Link>
            </div>
            <ul className="mt-2 space-y-2 text-sm">
              {merges.map((m) => {
                const otherId =
                  m.candidateAId === c.id ? m.candidateBId : m.candidateAId;
                return (
                  <li key={m.id}>
                    <Link
                      href={`/repository/${otherId}`}
                      className="text-amber-900 underline"
                    >
                      Possible match
                    </Link>
                    <span className="ml-2 text-amber-800">
                      {m.reason} · {m.status}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
