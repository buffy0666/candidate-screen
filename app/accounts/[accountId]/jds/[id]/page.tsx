import { eq, and } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession, requireAccountAccess } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";
import { RunScoringButton } from "@/components/RunScoringButton";

export const dynamic = "force-dynamic";

export default async function AccountJdDetail({
  params,
}: {
  params: Promise<{ accountId: string; id: string }>;
}) {
  const { accountId, id } = await params;
  const session = await requireSession();
  let account;
  try {
    account = await requireAccountAccess(session, accountId);
  } catch {
    notFound();
  }

  const [jd] = await db
    .select()
    .from(jobDescriptions)
    .where(
      and(eq(jobDescriptions.id, id), eq(jobDescriptions.accountId, accountId)),
    )
    .limit(1);
  if (!jd) notFound();

  return (
    <>
      <Nav account={account} isAdmin={session.role === "admin"} />
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8">
        <div>
          <Link
            href={`/accounts/${accountId}/jds`}
            className="text-sm text-blue-700"
          >
            ← All JDs in {account.name}
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">{jd.title}</h1>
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
          <RunScoringButton accountId={accountId} jobDescriptionId={jd.id} />
          <Link
            className="text-sm text-blue-700 underline"
            href={`/accounts/${accountId}/assessments/${jd.id}`}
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
