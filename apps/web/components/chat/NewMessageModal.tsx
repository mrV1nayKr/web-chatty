"use client";

import { useEffect, useRef, useState } from "react";
import type { UserSearchResult } from "@chatty/shared";
import { useChatStore } from "@/store/chat";
import { useFriendsStore } from "@/store/friends";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { StatusDot } from "@/components/ui/StatusDot";

export function NewMessageModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const openDmWith = useChatStore((s) => s.openDmWith);
  const sendRequest = useFriendsStore((s) => s.sendRequest);
  const acceptRequest = useFriendsStore((s) => s.acceptRequest);
  const incoming = useFriendsStore((s) => s.incoming);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await searchUsers(query.trim()));
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, searchUsers]);

  async function startChat(user: UserSearchResult) {
    if (user.relation !== "friend") return;
    setBusyId(user.id);
    try {
      await openDmWith(user.id);
      onClose();
    } finally {
      setBusyId(null);
    }
  }

  async function friendAction(user: UserSearchResult) {
    setBusyId(user.id);
    try {
      if (user.relation === "pending_incoming") {
        const req = incoming.find((r) => r.requester.id === user.id);
        if (req) await acceptRequest(req.id);
      } else if (user.relation === "none") {
        await sendRequest(user.id);
        setResults((rs) =>
          rs.map((r) => (r.id === user.id ? { ...r, relation: "pending_outgoing" as const } : r))
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md gap-0 p-0">
        <DialogHeader className="border-b border-line p-4">
          <DialogTitle>New Message</DialogTitle>
          <DialogDescription>You can only message friends. Add people first from the Friends tab.</DialogDescription>
          <div className="mt-3">
            <Input
              autoFocus
              placeholder="Search by username…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto p-2">
          {searching && <p className="p-3 text-sm text-zinc-500">Searching…</p>}
          {!searching && query && results.length === 0 && (
            <p className="p-3 text-sm text-zinc-500">No users found.</p>
          )}
          {results.map((u) => (
            <div
              key={u.id}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 hover:bg-zinc-800"
            >
              <button
                onClick={() => void startChat(u)}
                disabled={u.relation !== "friend" || busyId === u.id}
                className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
              >
                <div className="relative">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold">
                    {u.username.slice(0, 2).toUpperCase()}
                  </div>
                  <StatusDot
                    status={u.status}
                    className="h-2.5 w-2.5"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{u.username}</p>
                  <p className="text-xs text-zinc-500">
                    {u.relation === "friend"
                      ? "Friends — click to message"
                      : u.relation === "pending_outgoing"
                        ? "Request sent"
                        : u.relation === "pending_incoming"
                          ? "Wants to add you"
                          : u.relation === "blocked" || u.relation === "blocked_by"
                            ? "Unavailable"
                            : u.status}
                  </p>
                </div>
              </button>
              {u.relation === "none" && (
                <Button
                  size="sm"
                  onClick={() => void friendAction(u)}
                  disabled={busyId === u.id}
                >
                  Add
                </Button>
              )}
              {u.relation === "pending_incoming" && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void friendAction(u)}
                  disabled={busyId === u.id}
                >
                  Accept
                </Button>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
