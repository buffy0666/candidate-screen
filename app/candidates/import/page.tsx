import { desc, eq } from "drizzle-orm";
import { Nav } from "@/components/Nav";
import { ImportWizard } from "@/components/ImportWizard";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const { orgId } = await requireOrgAndUser();
  const jobs = await db
    .select({
      id: jobDescriptions.id,
      title: jobDescriptions.title,
      company: jobDescriptions.company,
    })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.orgId, orgId))
    .orderBy(desc(jobDescriptions.createdAt));

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Import candidates</h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload a CSV or XLSX, map the columns, then immediately choose the job description you want this import assessed against.
        </p>
        <ImportWizard jobs={jobs} />
      </main>
    </>
  );
}
