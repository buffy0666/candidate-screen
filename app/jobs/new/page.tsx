import { Nav } from "@/components/Nav";
import { JobForm } from "@/components/JobForm";

export default function NewJobPage() {
  return (
    <>
      <Nav />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">New job description</h1>
        <p className="mt-1 text-sm text-slate-600">
          Paste the JD text. We&apos;ll extract required skills, seniority, and
          location constraints for scoring.
        </p>
        <JobForm />
      </main>
    </>
  );
}
