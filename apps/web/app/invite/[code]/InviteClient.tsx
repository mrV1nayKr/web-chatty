"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { UserSearchResult } from "@chatty/shared";
import { api } from "@/lib/api";
import { useFriendsStore } from "@/store/friends";

export function InviteClient({ code }: { code: string }) {
  const router = useRouter();
  const [user, setUser] = useState<UserSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ user: UserSearchResult }>(`/users/invite/${encodeURIComponent(code)}`)
      .then(({ data }) => setUser(data.user))
      .catch(() => setError("This invite link is invalid or has expired."));
  }, [code]);

  async function act() {
    if (!user) return;
    setBusy(true);
    try {
      if (user.relation === "pending_incoming") {
        await useFriendsStore.getState().loadAll();
        const req = useFriendsStore.getState().incoming.find((r) => r.requester.id === user.id);
        if (req) await useFriendsStore.getState().acceptRequest(req.id);
        setDone("Friend request accepted!");
      } else {
        await useFriendsStore.getState().sendRequest(user.id);
        setDone("Friend request sent!");
      }
      setTimeout(() => router.replace("/dashboard"), 1200);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const relationLabel: Record<string, string> = {
    friend: "You're already friends!",
    pending_outgoing: "Request already sent",
    pending_incoming: "Wants to add you — accept?",
    blocked: "You blocked this user",
    blocked_by: "This user blocked you",
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-1 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface-2 p-8 text-center shadow-2xl">
        <h1 className="text-xl font-bold text-white">Chatty Invite</h1>
        {error && <p className="mt-4 text-sm text-zinc-300">{error}</p>}
        {!user && !error && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}
        {user && (
          <>
            <div className="mx-auto mt-6 flex h-20 w-20 items-center justify-center rounded-full bg-zinc-700 text-2xl font-bold text-white">
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <p className="mt-4 text-lg font-semibold text-white">{user.username}</p>
            <p className="text-sm text-zinc-500">{user.status}</p>
            {done ? (
              <p className="mt-6 text-sm font-medium text-zinc-300">{done}</p>
            ) : user.relation === "friend" ? (
              <p className="mt-6 text-sm text-zinc-300">{relationLabel.friend}</p>
            ) : user.relation === "blocked" || user.relation === "blocked_by" ? (
              <p className="mt-6 text-sm text-zinc-500">{relationLabel[user.relation]}</p>
            ) : user.relation === "pending_outgoing" ? (
              <p className="mt-6 text-sm text-zinc-500">{relationLabel.pending_outgoing}</p>
            ) : (
              <button
                onClick={() => void act()}
                disabled={busy}
                className="mt-6 w-full rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
              >
                {busy
                  ? "Working…"
                  : user.relation === "pending_incoming"
                    ? "Accept friend request"
                    : "Send friend request"}
              </button>
            )}
            <button
              onClick={() => router.replace("/dashboard")}
              className="mt-4 text-sm text-zinc-500 hover:text-white"
            >
              Go to dashboard
            </button>
          </>
        )}
      </div>
    </div>
  );
}
