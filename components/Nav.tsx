import Link from "next/link";

export function Nav() {
  return (
    <nav className="border-b bg-white">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
        <Link href="/" className="font-semibold">
          Candidate Screen
        </Link>
        <Link href="/candidates" className="text-sm text-slate-600 hover:text-slate-900">
          Candidates
        </Link>
        <Link href="/jobs" className="text-sm text-slate-600 hover:text-slate-900">
          Jobs
        </Link>
        <Link href="/assessments" className="text-sm text-slate-600 hover:text-slate-900">
          Assessments
        </Link>
      </div>
    </nav>
  );
}
