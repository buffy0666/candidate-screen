import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AccountJdsPage({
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

  const rows = await db
    .select()
    .from(jobDescriptions)
    .where(eq(jobDescriptions.accountId, accountId))
    .orderBy(desc(jobDescriptions.createdAt));

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Job descriptions</h1>
          <Link
            href={`/accounts/${accountId}/jds/new`}
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
          >
            New JD
          </Link>
        </div>
        <div className="space-y-2">
          {rows.map((j) => (
            <Link
              key={j.id}
              href={`/accounts/${accountId}/jds/${j.id}`}
              className="block rounded-lg border bg-white p-4 hover:shadow"
            >
              <div className="font-medium">{j.title}</div>
              <div className="text-sm text-slate-500">
                {j.company ?? "—"} · {j.parsed?.remotePolicy ?? "unspecified"}
              </div>
            </Link>
          ))}
          {!rows.length && (
            <p className="text-sm text-slate-500">
              No job descriptions for this account yet.
            </p>
          )}
        </div>
      </main>
    </>
  );
}
