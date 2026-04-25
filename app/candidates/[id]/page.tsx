import { eq, desc } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { candidates, resumes, assessments, jobDescriptions } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";
import { Nav } from "@/components/Nav";
import { ResumeUpload } from "@/components/ResumeUpload";

export const dynamic = "force-dynamic";

export default async function CandidateDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { orgId } = await requireOrgAndUser();

  const [c] = await db
    .select()
    .from(candidates)
    .where(eq(candidates.id, id))
    .limit(1);
  if (!c || c.orgId !== orgId) notFound();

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
    .where(eq(assessments.candidateId, c.id))
    .orderBy(desc(assessments.createdAt));

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">{c.fullName ?? "(no name)"}</h1>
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
          <h2 className="font-medium">Assessments</h2>
          <div className="mt-2 space-y-2">
            {assessRows.map(({ a, jd }) => (
              <Link
                key={a.id}
                href={`/assessments/${a.jobDescriptionId}`}
                className="flex items-center justify-between rounded border p-3 text-sm hover:bg-slate-50"
              >
                <span>{jd?.title ?? "(JD removed)"}</span>
                <span className="uppercase text-xs">{a.label} · {a.score}</span>
              </Link>
            ))}
            {!assessRows.length && (
              <p className="text-sm text-slate-500">No assessments yet.</p>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
