import Link from "next/link";

type NavProps = {
  account?: { id: string; name: string };
  isAdmin?: boolean;
};

export function Nav({ account, isAdmin }: NavProps) {
  return (
    <nav className="border-b bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
        <Link href="/" className="font-semibold">
          Candidate Screen
        </Link>
        <Link
          href="/accounts"
          className="text-sm text-slate-600 hover:text-slate-900"
        >
          Accounts
        </Link>
        {account && (
          <>
            <span className="text-slate-300">›</span>
            <span className="text-sm font-medium text-slate-800">
              {account.name}
            </span>
            <Link
              href={`/accounts/${account.id}/candidates`}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Candidates
            </Link>
            <Link
              href={`/accounts/${account.id}/imports`}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Imports
            </Link>
            <Link
              href={`/accounts/${account.id}/jds`}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Jobs
            </Link>
            <Link
              href={`/accounts/${account.id}/assessments`}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Assessments
            </Link>
          </>
        )}
        {isAdmin && (
          <span className="ml-auto flex items-center gap-4">
            <Link
              href="/repository"
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Repository
            </Link>
            <Link
              href="/admin/merges"
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Merges
            </Link>
            <Link
              href="/admin/accounts"
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Admin
            </Link>
          </span>
        )}
      </div>
    </nav>
  );
}
