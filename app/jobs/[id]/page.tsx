import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";
import { Nav } from "@/components/Nav";
import { RunScoringButton } from "@/components/RunScoringButton";

export const dynamic = "force-dynamic";

export default async function JobDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { orgId } = await requireOrgAndUser();
  const [jd] = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, id))
    .limit(1);
  if (!jd || jd.orgId !== orgId) notFound();

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">{jd.title}</h1>
          <div className="text-sm text-slate-500">{jd.company ?? "—"}</div>
        </div>

        {jd.parsed && (
          <section className="rounded-lg border bg-white p-4 text-sm">
            <h2 className="font-medium">Parsed fields</h2>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <dt className="text-slate-500">Min years</dt>
              <dd>{jd.parsed.minYears ?? "—"}</dd>
              <dt className="text-slate-500">Seniority</dt>
              <dd>{jd.parsed.seniority ?? "—"}</dd>
              <dt className="text-slate-500">Remote policy</dt>
              <dd>{jd.parsed.remotePolicy}</dd>
              <dt className="text-slate-500">Location hard constraint?</dt>
              <dd>{jd.parsed.locationIsHardConstraint ? "yes" : "no"}</dd>
              <dt className="text-slate-500">Required skills</dt>
              <dd>{jd.parsed.requiredSkills.join(", ") || "—"}</dd>
              <dt className="text-slate-500">Nice to have</dt>
              <dd>{jd.parsed.niceToHave.join(", ") || "—"}</dd>
            </dl>
          </section>
        )}

        <section className="flex items-center gap-3">
          <RunScoringButton jobDescriptionId={jd.id} />
          <Link
            className="text-sm text-blue-700 underline"
            href={`/assessments/${jd.id}`}
          >
            View ranked results →
          </Link>
        </section>

        <section className="rounded-lg border bg-white p-4">
          <h2 className="font-medium">Raw JD</h2>
          <pre className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
            {jd.rawText}
          </pre>
        </section>
      </main>
    </>
  );
}
