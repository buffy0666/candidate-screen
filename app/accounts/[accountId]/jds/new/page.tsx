import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { JobForm } from "@/components/JobForm";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function NewAccountJdPage({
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

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">New job description</h1>
        <p className="mt-1 text-sm text-slate-600">
          Saving to <span className="font-medium">{account.name}</span>. Paste
          the JD text — we&apos;ll extract required skills, seniority, and
          location constraints for scoring.
        </p>
        <JobForm accountId={accountId} />
      </main>
    </>
  );
}
