import { redirect } from "next/navigation";

// Legacy global candidate URL — admins should look at the canonical record
// in the repository view.
export default async function CandidateRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/repository/${id}`);
}
