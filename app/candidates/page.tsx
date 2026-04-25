import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { candidates } from "@/lib/db/schema";
import { requireOrgAndUser } from "@/lib/org";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function CandidatesPage() {
  const { orgId } = await requireOrgAndUser();
  const rows = await db
    .select()
    .from(candidates)
    .where(eq(candidates.orgId, orgId))
    .orderBy(desc(candidates.createdAt))
    .limit(200);

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Candidates</h1>
          <Link
            href="/candidates/import"
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
          >
            Import CSV / XLSX
          </Link>
        </div>
        <div className="overflow-hidden rounded-lg border bg-white">
          <table className="min-w-full divide-y text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Location</th>
                <th className="px-4 py-2">Years</th>
                <th className="px-4 py-2">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link className="text-blue-700" href={`/candidates/${c.id}`}>
                      {c.fullName ?? "(no name)"}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{c.currentTitle ?? "—"}</td>
                  <td className="px-4 py-2">{c.location ?? "—"}</td>
                  <td className="px-4 py-2">{c.yearsExperience ?? "—"}</td>
                  <td className="px-4 py-2">{c.email ?? "—"}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No candidates yet. Import a CSV to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
