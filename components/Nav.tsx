import Link from "next/link";

type NavProps = {
  account?: { id: string; name: string };
  isAdmin?: boolean;
};

const navLinkClass =
  "rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

const adminLinkClass =
  "rounded-md px-3 py-1.5 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900";

export function Nav({ account, isAdmin }: NavProps) {
  return (
    <nav className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur supports-[backdrop-filter]:bg-white/70">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-6 py-3">
        <Link href="/" className="mr-2 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-slate-700 text-[11px] font-semibold tracking-wide text-white shadow-sm">
            CS
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              Candidate Screen
            </span>
            <span className="block text-[11px] uppercase tracking-[0.14em] text-slate-400">
              Recruiter workspace
            </span>
          </span>
        </Link>

        <div className="flex flex-1 flex-wrap items-center gap-1">
          <Link href="/accounts" className={navLinkClass}>
            Accounts
          </Link>
          {account && (
            <>
              <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-medium text-slate-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {account.name}
              </span>
              <Link
                href={`/accounts/${account.id}`}
                className={navLinkClass}
              >
                Overview
              </Link>
              <Link
                href={`/accounts/${account.id}/candidates`}
                className={navLinkClass}
              >
                Candidates
              </Link>
              <Link
                href={`/accounts/${account.id}/imports`}
                className={navLinkClass}
              >
                Imports
              </Link>
              <Link href={`/accounts/${account.id}/jds`} className={navLinkClass}>
                Jobs
              </Link>
              <Link
                href={`/accounts/${account.id}/assessments`}
                className={navLinkClass}
              >
                Assessments
              </Link>
              <Link href={`/accounts/${account.id}/rules`} className={navLinkClass}>
                Rules
              </Link>
            </>
          )}
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-2">
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 sm:inline">
              Admin
            </span>
            <Link href="/repository" className={adminLinkClass}>
              Repository
            </Link>
            <Link href="/admin/merges" className={adminLinkClass}>
              Merges
            </Link>
            <Link href="/admin/accounts" className={adminLinkClass}>
              Accounts
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
