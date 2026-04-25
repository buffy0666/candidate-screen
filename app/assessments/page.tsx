import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AssessmentsIndex() {
  const { orgId } = await requireOrgAndUser();
  const jds = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.orgId, orgId))
    .orderBy(desc(jobDescriptions.createdAt));

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Assessments</h1>
        <p className="mt-1 text-sm text-slate-600">
          Pick a job to see ranked candidates.
        </p>
        <div className="mt-6 space-y-2">
          {jds.map((j) => (
            <Link
              key={j.id}
              href={`/assessments/${j.id}`}
              className="block rounded-lg border bg-white p-4 hover:shadow"
            >
              <div className="font-medium">{j.title}</div>
              <div className="text-sm text-slate-500">{j.company ?? "—"}</div>
            </Link>
          ))}
          {!jds.length && (
            <p className="text-sm text-slate-500">No job descriptions yet.</p>
          )}
        </div>
      </main>
    </>
  );
}
