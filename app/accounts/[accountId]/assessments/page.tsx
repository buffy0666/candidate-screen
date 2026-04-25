import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AccountAssessmentsIndex({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const session = await requireSession();
  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    notFound();
  }

  const jds = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.accountId, accountId))
    .orderBy(desc(jobDescriptions.createdAt));

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Assessments</h1>
        <p className="mt-1 text-sm text-slate-600">
          Pick a job to see ranked candidates within {account.name}.
        </p>
        <div className="mt-6 space-y-2">
          {jds.map((j) => (
            <Link
              key={j.id}
              href={`/accounts/${accountId}/assessments/${j.id}`}
              className="block rounded-lg border bg-white p-4 hover:shadow"
            >
              <div className="font-medium">{j.title}</div>
              <div className="text-sm text-slate-500">{j.company ?? "—"}</div>
            </Link>
          ))}
          {!jds.length && (
            <p className="text-sm text-slate-500">No JDs yet for this account.</p>
          )}
        </div>
      </main>
    </>
  );
}
