import { notFound } from "next/navigation";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { getScoringRulesForAccount } from "@/lib/scoring/rules";
import { Nav } from "@/components/Nav";
import { RulesEditor } from "@/components/RulesEditor";

export const dynamic = "force-dynamic";

export default async function AccountRulesPage({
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

  const rules = await getScoringRulesForAccount(accountId);

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            {account.name}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Rules
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure the visible scoring factors, their weights, and the recruiter-facing methodology for this account.
          </p>
        </div>

        <RulesEditor
          accountId={accountId}
          initialMethodology={rules.methodology}
          initialFactors={rules.factors}
        />
      </main>
    </>
  );
}
