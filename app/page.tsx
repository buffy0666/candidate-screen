import { redirect } from "next/navigation";
import { requireSession, listAccessibleAccounts } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await requireSession();
  const accessible = await listAccessibleAccounts(session);

  if (accessible.length === 1) {
    redirect(`/accounts/${accessible[0].id}`);
  }
  redirect("/accounts");
}
