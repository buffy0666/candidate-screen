import { Nav } from "@/components/Nav";
import { NewAccountForm } from "@/components/admin/NewAccountForm";
import { requireAdmin } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function NewAccountPage() {
  await requireAdmin();
  return (
    <>
      <Nav isAdmin />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">New account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Accounts are the workflow container for a single client company.
          Each account has its own candidates, imports, JDs, and assessments.
        </p>
        <NewAccountForm />
      </main>
    </>
  );
}
