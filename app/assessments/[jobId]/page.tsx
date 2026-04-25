import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { assessments, candidates, jobDescriptions } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

const LABEL_CLASS: Record<string, string> = {
  great: "bg-emerald-100 text-emerald-800",
  good: "bg-green-100 text-green-800",
  fair: "bg-amber-100 text-amber-800",
  poor: "bg-red-100 text-red-800",
};

export default async function AssessmentsForJob({
  params,
  searchParams,
}: {
  params: Promise<{ jobId: string }>;
  searchParams: Promise<{ importId?: string }>;
}) {
  const { jobId } = await params;
  const { importId } = await searchParams;
  const { orgId } = await requireOrgAndUser();

  const [jd] = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, jobId))
    .limit(1);
  if (!jd || jd.orgId !== orgId) notFound();

  const whereClause = importId
    ? and(
        eq(assessments.jobDescriptionId, jobId),
        eq(candidates.sourceImportId, importId),
      )
    : eq(assessments.jobDescriptionId, jobId);

  const rows = await db
    .select({
      a: assessments,
      candidate: candidates,
    })
    .from(assessments)
    .innerJoin(candidates, eq(assessments.candidateId, candidates.id))
    .where(whereClause)
    .orderBy(desc(assessments.score));

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Link href={`/jobs/${jd.id}`} className="text-sm text-blue-700">
          ← {jd.title}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">
          {importId ? "Ranked candidates from this import" : "Ranked candidates"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {importId
            ? "These results only show the candidates from the import batch you just assessed."
            : "These results show all candidates assessed against this job description."}
        </p>
        {importId && (
          <div className="mt-3">
            <Link href={`/assessments/${jd.id}`} className="text-sm text-blue-700 underline">
              See all candidates assessed for this JD
            </Link>
          </div>
        )}
        <div className="mt-6 space-y-3">
          {rows.map(({ a, candidate }) => (
            <div key={a.id} className="rounded-lg border bg-white p-4">
              <div className="flex items-start justify-between">
                <div>
                  <Link
                    href={`/candidates/${candidate.id}`}
                    className="text-lg font-medium text-blue-700"
                  >
                    {candidate.fullName ?? "(no name)"}
                  </Link>
                  <div className="text-sm text-slate-500">
                    {candidate.currentTitle ?? "—"} · {candidate.location ?? "—"}
                  </div>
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
