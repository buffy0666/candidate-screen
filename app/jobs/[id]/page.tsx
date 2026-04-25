import { redirect, notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { jobDescriptions } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function JobsLegacyRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireSession();
  const [jd] = await db
    .select({ id: jobDescriptions.id, accountId: jobDescriptions.accountId, orgId: jobDescriptions.orgId })
    .from(jobDescriptions)
    .where(eq(jobDescriptions.id, id))
    .limit(1);
  if (!jd || jd.orgId !== session.orgId) notFound();
  redirect(`/accounts/${jd.accountId}/jds/${jd.id}`);
}
