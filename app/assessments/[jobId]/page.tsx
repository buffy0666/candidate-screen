import { redirect, notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function AssessmentsLegacyRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ jobId: string }>;
  searchParams: Promise<{ importId?: string }>;
}) {
  const { jobId } = await params;
  const { importId } = await searchParams;
  const session = await requireSession();
  const [jd] = await db
    .select({ id: jobDescriptions.id, accountId: jobDescriptions.accountId, orgId: jobDescriptions.orgId })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, jobId))
    .limit(1);
  if (!jd || jd.orgId !== session.orgId) notFound();
  const target = importId
    ? `/accounts/${jd.accountId}/assessments/${jd.id}?importId=${importId}`
    : `/accounts/${jd.accountId}/assessments/${jd.id}`;
  redirect(target);
}
