"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Member = {
  userId: string;
  email: string;
  role: "admin" | "manager" | "recruiter";
};

type Collaborator = { userId: string; email: string };

export function CollaboratorsForm({
  accountId,
  acId,
  canEdit,
  primaryUserId,
  members,
  collaborators,
}: {
  accountId: string;
  acId: string;
  canEdit: boolean;
  primaryUserId: string | null;
  members: Member[];
  collaborators: Collaborator[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const primary = useMemo(
    () => members.find((m) => m.userId === primaryUserId) ?? null,
    [members, primaryUserId],
  );
  const collaboratorIds = useMemo(
    () => new Set(collaborators.map((c) => c.userId)),
    [collaborators],
  );
  const pickable = useMemo(
    () =>
      members.filter(
        (m) =>
          m.userId !== primaryUserId && !collaboratorIds.has(m.userId),
      ),
    [members, primaryUserId, collaboratorIds],
  );
  const [pickUserId, setPickUserId] = useState<string>(
    pickable[0]?.userId ?? "",
  );

  const primaryOptions = useMemo(
    () => members.filter((m) => m.userId !== primaryUserId),
    [members, primaryUserId],
  );
  const [primaryPick, setPrimaryPick] = useState<string>(
    primaryOptions[0]?.userId ?? "",
  );

  async function addCollaborator() {
    if (!pickUserId) return;
    setPending("add");
    setError(null);
    const res = await fetch(
      `/api/accounts/${accountId}/candidates/${acId}/collaborators`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: pickUserId }),
      },
    );
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  async function removeCollaborator(userId: string) {
    setPending(`rm-${userId}`);
    setError(null);
    const res = await fetch(
      `/api/accounts/${accountId}/candidates/${acId}/collaborators?userId=${userId}`,
      { method: "DELETE" },
    );
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  async function setPrimary(userId: string | null) {
    setPending("primary");
    setError(null);
    const res = await fetch(
      `/api/accounts/${accountId}/candidates/${acId}/primary`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId }),
      },
    );
    setPending(null);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="text-xs uppercase text-slate-500">
          Primary recruiter
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="font-medium">
            {primary ? primary.email : "Unassigned"}
          </span>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              {primaryOptions.length > 0 && (
                <>
                  <select
                    value={primaryPick}
                    onChange={(e) => setPrimaryPick(e.target.value)}
                    className="rounded border px-2 py-1"
                  >
                    {primaryOptions.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.email} ({m.role})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      primaryPick && setPrimary(primaryPick)
                    }
                    disabled={pending !== null || !primaryPick}
                    className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-50"
                  >
                    Reassign
                  </button>
                </>
              )}
              {primary && (
                <button
                  type="button"
                  onClick={() => setPrimary(null)}
                  disabled={pending !== null}
                  className="text-xs text-red-700 hover:underline disabled:opacity-50"
                >
                  Unassign
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="text-xs uppercase text-slate-500">Collaborators</div>
        <ul className="mt-1 space-y-1">
          {collaborators.map((c) => (
            <li
              key={c.userId}
              className="flex items-center justify-between rounded border px-2 py-1"
            >
              <span>{c.email}</span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => removeCollaborator(c.userId)}
                  disabled={pending === `rm-${c.userId}`}
                  className="text-xs text-red-700 hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
          {!collaborators.length && (
            <li className="text-slate-500">None.</li>
          )}
        </ul>
        {canEdit && pickable.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={pickUserId}
              onChange={(e) => setPickUserId(e.target.value)}
              className="rounded border px-2 py-1"
            >
              {pickable.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.email} ({m.role})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addCollaborator}
              disabled={pending !== null || !pickUserId}
              className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-50"
            >
              {pending === "add" ? "Adding…" : "Add collaborator"}
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
