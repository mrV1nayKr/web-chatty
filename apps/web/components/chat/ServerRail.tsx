"use client";

import { useState } from "react";
import { useServersStore } from "@/store/servers";
import { CreateServerModal } from "@/components/chat/CreateServerModal";
import { JoinServerModal } from "@/components/chat/JoinServerModal";

export function ServerRail() {
  const servers = useServersStore((s) => s.servers);
  const activeServerId = useServersStore((s) => s.activeServerId);
  const selectServer = useServersStore((s) => s.selectServer);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);

  return (
    <nav className="flex w-16 flex-col items-center gap-2 overflow-y-auto border-r border-zinc-800 bg-zinc-950 py-3">
      {/* Home / DMs */}
      <button
        onClick={() => selectServer(null)}
        title="Direct Messages"
        className={`flex h-12 w-12 items-center justify-center rounded-2xl text-xl transition ${
          activeServerId === null
            ? "bg-brand-500 text-white"
            : "bg-zinc-800 text-zinc-300 hover:bg-brand-500 hover:text-white"
        }`}
      >
        💬
      </button>

      <div className="h-px w-8 bg-zinc-800" />

      {servers.map((s) => (
        <button
          key={s.id}
          onClick={() => selectServer(s.id)}
          title={s.name}
          className={`flex h-12 w-12 items-center justify-center rounded-2xl text-sm font-bold transition ${
            activeServerId === s.id
              ? "bg-brand-500 text-white"
              : "bg-zinc-800 text-zinc-300 hover:bg-brand-500 hover:text-white"
          }`}
        >
          {s.name.slice(0, 2).toUpperCase()}
        </button>
      ))}

      <button
        onClick={() => setShowCreate(true)}
        title="Create Server"
        className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800 text-xl text-green-400 transition hover:bg-green-600 hover:text-white"
      >
        +
      </button>
      <button
        onClick={() => setShowJoin(true)}
        title="Join Server"
        className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800 text-xl text-zinc-400 transition hover:bg-zinc-700 hover:text-white"
      >
        🧭
      </button>

      {showCreate && <CreateServerModal onClose={() => setShowCreate(false)} />}
      {showJoin && <JoinServerModal onClose={() => setShowJoin(false)} />}
    </nav>
  );
}
