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
      <main className="mx-auto max-w-7xl px-6 py-10">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 p-8 text-white shadow-sm">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-200">
                Workspace overview
              </div>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight">
                Accounts
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                Each account runs as its own recruiting workflow with separate
                candidates, imports, job descriptions, and ranked assessments.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3">
                <div className="text-xs font-medium uppercase tracking-[0.2em] text-slate-300">
                  Visible now
                </div>
                <div className="mt-1 text-2xl font-semibold">
                  {accessible.length}
                </div>
              </div>
              {isAdmin && (
                <Link
                  href="/admin/accounts/new"
                  className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100"
                >
                  New account
                </Link>
              )}
            </div>
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Available accounts
              </h2>
              <p className="text-sm text-slate-600">
                Open an account to manage candidates, job orders, imports, and
                assessments.
              </p>
            </div>
          </div>

          {accessible.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {accessible.map((a) => (
                <Link
                  key={a.id}
                  href={`/accounts/${a.id}`}
                  className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-lg font-semibold text-slate-900">
                        {a.name}
                      </div>
                      <div className="mt-2 inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                        /{a.slug}
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500 transition group-hover:bg-slate-900 group-hover:text-white">
                      Open →
                    </span>
                  </div>
                  <p className="mt-4 text-sm leading-6 text-slate-600">
                    View workflow activity, candidate pipelines, imports, and
                    ranked matches for {a.name}.
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 shadow-sm">
              You don&apos;t have access to any accounts yet.
              {isAdmin
                ? " Create one to get started."
                : " Ask an admin to assign you to an account."}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
