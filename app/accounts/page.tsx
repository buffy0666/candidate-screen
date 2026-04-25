import Link from "next/link";
import { requireSession, listAccessibleAccounts } from "@/lib/auth/context";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AccountsPicker() {
  const session = await requireSession();
  const accessible = await listAccessibleAccounts(session);
  const isAdmin = session.role === "admin";

  return (
    <>
      <Nav isAdmin={isAdmin} />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Accounts</h1>
          {isAdmin && (
            <Link
              href="/admin/accounts/new"
              className="rounded bg-slate-900 px-4 py-2 text-sm text-white"
            >
              New account
            </Link>
          )}
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Each account is a separate workflow with its own candidates, imports,
          job descriptions, and assessments.
        </p>

        <div className="mt-6 space-y-2">
          {accessible.map((a) => (
            <Link
              key={a.id}
              href={`/accounts/${a.id}`}
              className="block rounded-lg border bg-white p-4 hover:shadow"
            >
              <div className="font-medium">{a.name}</div>
              <div className="text-sm text-slate-500">/{a.slug}</div>
            </Link>
          ))}
          {!accessible.length && (
            <div className="rounded-lg border bg-amber-50 p-4 text-sm text-amber-900">
              You don&apos;t have access to any accounts yet.
              {isAdmin
                ? " Create one to get started."
                : " Ask an admin to assign you to an account."}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
