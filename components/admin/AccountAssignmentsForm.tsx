"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type UserOption = {
  id: string;
  email: string;
  role: "admin" | "manager" | "recruiter";
};

type Assignment = {
  userId: string;
  email: string;
  role: "manager" | "recruiter";
};

export function AccountAssignmentsForm({
  accountId,
  members,
  candidates,
}: {
  accountId: string;
  members: Assignment[];
  candidates: UserOption[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickUserId, setPickUserId] = useState(candidates[0]?.id ?? "");
  const [pickRole, setPickRole] = useState<"manager" | "recruiter">(
    "recruiter",
  );

  async function add() {
    if (!pickUserId) return;
    setPending("add");
    setError(null);
    const res = await fetch(`/api/admin/accounts/${accountId}/assignments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: pickUserId, role: pickRole }),
    });
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  async function remove(userId: string) {
    setPending(userId);
    setError(null);
    const res = await fetch(
      `/api/admin/accounts/${accountId}/assignments?userId=${userId}`,
      { method: "DELETE" },
    );
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-lg border bg-white text-sm">
        {members.map((m) => (
          <li
            key={m.userId}
            className="flex items-center justify-between px-4 py-3"
          >
            <div>
              <div className="font-medium">{m.email}</div>
              <div className="text-xs text-slate-500">{m.role}</div>
            </div>
            <button
              type="button"
              onClick={() => remove(m.userId)}
              disabled={pending === m.userId}
              className="text-sm text-red-700 hover:underline disabled:opacity-50"
            >
              Remove
            </button>
          </li>
        ))}
        {!members.length && (
          <li className="px-4 py-6 text-center text-sm text-slate-500">
            No managers or recruiters assigned to this account yet.
          </li>
        )}
      </ul>

      {candidates.length > 0 && (
        <div className="rounded-lg border bg-white p-4">
          <h3 className="text-sm font-medium">Add member</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={pickUserId}
              onChange={(e) => setPickUserId(e.target.value)}
              className="rounded border px-2 py-1 text-sm"
            >
              {candidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email} ({u.role})
                </option>
              ))}
            </select>
            <select
              value={pickRole}
              onChange={(e) =>
                setPickRole(e.target.value as "manager" | "recruiter")
              }
              className="rounded border px-2 py-1 text-sm"
            >
              <option value="recruiter">recruiter</option>
              <option value="manager">manager</option>
            </select>
            <button
              type="button"
              onClick={add}
              disabled={pending === "add"}
              className="rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-50"
            >
              {pending === "add" ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
