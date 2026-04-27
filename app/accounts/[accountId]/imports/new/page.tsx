import { eq, desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { ImportWizard } from "@/components/ImportWizard";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function AccountImportNew({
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

  const jobs = await db
    .select({
      id: jobDescriptions.id,
      title: jobDescriptions.title,
      company: jobDescriptions.company,
    })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.accountId, accountId))
    .orderBy(desc(jobDescriptions.createdAt));

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Import candidates</h1>
        <p className="mt-1 text-sm text-slate-600">
          Importing into <span className="font-medium">{account.name}</span>.
          Upload a CSV or XLSX, or enter one candidate manually, then choose
          the JD you want this batch assessed against.
        </p>
        <ImportWizard accountId={accountId} jobs={jobs} />
      </main>
    </>
  );
}
