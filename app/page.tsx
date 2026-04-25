import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Candidate Screen</h1>
      <p className="mt-2 text-slate-600">
        AI-assisted candidate review. Import candidates, paste a job
        description, and get a ranked assessment.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <Link
          href="/candidates"
          className="rounded-lg border bg-white p-4 hover:shadow"
        >
          <div className="font-medium">Candidates</div>
          <div className="text-sm text-slate-500">
            Import and browse candidates
          </div>
        </Link>
        <Link
          href="/jobs"
          className="rounded-lg border bg-white p-4 hover:shadow"
        >
          <div className="font-medium">Job descriptions</div>
          <div className="text-sm text-slate-500">
            Paste or upload a JD
          </div>
        </Link>
        <Link
          href="/assessments"
          className="rounded-lg border bg-white p-4 hover:shadow"
        >
          <div className="font-medium">Assessments</div>
          <div className="text-sm text-slate-500">Ranked results</div>
        </Link>
      </div>
    </main>
  );
}
