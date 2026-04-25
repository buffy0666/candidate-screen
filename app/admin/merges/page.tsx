import Link from "next/link";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  candidateMergeSuggestions,
  candidates,
  accountCandidates,
  candidateIdentifiers,
} from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { MergeSuggestionActions } from "@/components/admin/MergeSuggestionActions";

export const dynamic = "force-dynamic";

type CandidateSide = {
  id: string;
  fullName: string | null;
  email: string | null;
  location: string | null;
  currentTitle: string | null;
  accountCount: number;
  identifierCount: number;
  createdAt: Date;
};

export default async function AdminMergesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: statusParam } = await searchParams;
  const status =
    statusParam === "dismissed" || statusParam === "merged"
      ? statusParam
      : "open";
  const session = await requireAdmin();

  const suggestions = await db
    .select()
    .from(candidateMergeSuggestions)
    .where(
      and(
        eq(candidateMergeSuggestions.orgId, session.orgId),
        eq(candidateMergeSuggestions.status, status),
      ),
    )
    .orderBy(desc(candidateMergeSuggestions.createdAt))
    .limit(200);

  const ids = Array.from(
    new Set(
      suggestions.flatMap((s) => [s.candidateAId, s.candidateBId]),
    ),
  );

  const sides = ids.length
    ? await db
        .select({
          id: candidates.id,
          fullName: candidates.fullName,
          email: candidates.email,
          location: candidates.location,
          currentTitle: candidates.currentTitle,
          createdAt: candidates.createdAt,
          accountCount: sql<number>`(
            SELECT COUNT(*)::int FROM ${accountCandidates}
            WHERE ${accountCandidates.candidateId} = ${candidates.id}
          )`,
          identifierCount: sql<number>`(
            SELECT COUNT(*)::int FROM ${candidateIdentifiers}
            WHERE ${candidateIdentifiers.candidateId} = ${candidates.id}
          )`,
        })
        .from(candidates)
        .where(inArray(candidates.id, ids))
    : [];

  const byId = new Map<string, CandidateSide>();
  for (const s of sides) byId.set(s.id, s);

  const tabs: Array<{ key: "open" | "dismissed" | "merged"; label: string }> = [
    { key: "open", label: "Open" },
    { key: "dismissed", label: "Dismissed" },
    { key: "merged", label: "Merged" },
  ];

  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Merge suggestions</h1>
        <p className="mt-1 text-sm text-slate-600">
          Pairs of canonical candidates that look like duplicates. Review each
          pair, then either dismiss (keep both) or merge into a single record.
          Merging preserves identifiers, resumes, assessments, and per-account
          context on the surviving candidate.
        </p>

        <nav className="mt-4 flex gap-3 text-sm">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={`/admin/merges?status=${t.key}`}
              className={
                t.key === status
                  ? "rounded bg-slate-900 px-3 py-1 text-white"
                  : "rounded border px-3 py-1 text-slate-700 hover:bg-slate-50"
              }
            >
              {t.label}
            </Link>
          ))}
        </nav>

        <div className="mt-6 space-y-4">
          {suggestions.map((s) => {
            const a = byId.get(s.candidateAId);
            const b = byId.get(s.candidateBId);
            return (
              <article
                key={s.id}
                className="rounded-lg border bg-white p-4 text-sm"
              >
                <header className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-medium">
                      Possible duplicate
                      {s.score && (
                        <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">
                          score {s.score}
                        </span>
                      )}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">{s.reason}</p>
                    <p className="text-xs text-slate-400">
                      {s.createdAt.toISOString().slice(0, 10)} · {s.status}
                    </p>
                  </div>
                </header>

                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <CandidateCard side="A" candidate={a} />
                  <CandidateCard side="B" candidate={b} />
                </div>

                {status === "open" && a && b && (
                  <MergeSuggestionActions
                    suggestionId={s.id}
                    candidateA={{
                      id: a.id,
                      label: a.fullName ?? a.email ?? a.id.slice(0, 8),
                    }}
                    candidateB={{
                      id: b.id,
                      label: b.fullName ?? b.email ?? b.id.slice(0, 8),
                    }}
                  />
                )}
              </article>
            );
          })}
          {!suggestions.length && (
            <p className="rounded border bg-white p-6 text-center text-sm text-slate-500">
              No {status} merge suggestions.
            </p>
          )}
        </div>
      </main>
    </>
  );
}

function CandidateCard({
  side,
  candidate,
}: {
  side: "A" | "B";
  candidate: CandidateSide | undefined;
}) {
  if (!candidate) {
    return (
      <div className="rounded border border-dashed p-3 text-slate-500">
        Candidate {side} no longer exists.
      </div>
    );
  }
  return (
    <div className="rounded border p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase text-slate-400">Candidate {side}</span>
        <Link
          href={`/repository/${candidate.id}`}
          className="text-xs text-blue-700"
        >
          View record →
        </Link>
      </div>
      <div className="mt-1 font-medium">
        {candidate.fullName ?? "(no name)"}
      </div>
      <div className="text-xs text-slate-600">
        {candidate.currentTitle ?? "—"} · {candidate.location ?? "—"}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-1 text-xs">
        <dt className="text-slate-500">Email</dt>
        <dd>{candidate.email ?? "—"}</dd>
        <dt className="text-slate-500">Accounts linked</dt>
        <dd>{candidate.accountCount}</dd>
        <dt className="text-slate-500">Identifiers</dt>
        <dd>{candidate.identifierCount}</dd>
        <dt className="text-slate-500">Added</dt>
        <dd>{candidate.createdAt.toISOString().slice(0, 10)}</dd>
      </dl>
    </div>
  );
}
