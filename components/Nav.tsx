import Link from "next/link";

type NavProps = {
  account?: { id: string; name: string };
  isAdmin?: boolean;
};

const navLinkClass =
  "rounded-full px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

export function Nav({ account, isAdmin }: NavProps) {
  return (
    <nav className="border-b border-slate-200 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-6 py-4">
        <Link href="/" className="mr-2 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-sm font-semibold text-white shadow-sm">
            CS
          </span>
          <span>
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              Candidate Screen
            </span>
            <span className="block text-xs text-slate-500">
              Recruiter workflow workspace
            </span>
          </span>
        </Link>

        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Link href="/accounts" className={navLinkClass}>
            Accounts
          </Link>
          {account && (
            <>
              <span className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700">
                {account.name}
              </span>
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
            </>
          )}
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/repository" className={navLinkClass}>
              Repository
            </Link>
            <Link href="/admin/merges" className={navLinkClass}>
              Merges
            </Link>
            <Link href="/admin/accounts" className={navLinkClass}>
              Admin
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
