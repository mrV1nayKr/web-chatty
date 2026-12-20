"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicUser } from "@chatty/shared";
import { useChatStore } from "@/store/chat";
import { Input } from "@/components/ui/Input";

export function NewMessageModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [searching, setSearching] = useState(false);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const openDmWith = useChatStore((s) => s.openDmWith);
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

  async function startChat(user: PublicUser) {
    await openDmWith(user.id);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-24" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-zinc-800 p-4">
          <h2 className="text-lg font-semibold text-white">New Message</h2>
          <div className="mt-3">
            <Input
              autoFocus
              placeholder="Search by username or email…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {searching && <p className="p-3 text-sm text-zinc-500">Searching…</p>}
          {!searching && query && results.length === 0 && (
            <p className="p-3 text-sm text-zinc-500">No users found.</p>
          )}
          {results.map((u) => (
            <button
              key={u.id}
              onClick={() => void startChat(u)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-zinc-800"
            >
              <div className="relative">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold">
                  {u.username.slice(0, 2).toUpperCase()}
                </div>
                <span
                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${
                    u.status === "online" ? "bg-green-500" : "bg-zinc-600"
                  }`}
                />
              </div>
              <div>
                <p className="text-sm font-medium text-white">{u.username}</p>
                <p className="text-xs text-zinc-500">{u.status}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
