"use client";

import { useState, type FormEvent } from "react";
import { useServersStore } from "@/store/servers";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export function JoinServerModal({ onClose }: { onClose: () => void }) {
  const joinServer = useServersStore((s) => s.joinServer);
  const [serverId, setServerId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await joinServer(serverId.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-white">Join a Server</h2>
        <p className="mt-1 text-sm text-zinc-400">Enter the server ID shared with you</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-sm text-zinc-400">Server ID</label>
              <Input required value={serverId} onChange={(e) => setServerId(e.target.value)} placeholder="64-character id" autoFocus />
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading || !serverId.trim()}>
              {loading ? "Joining…" : "Join Server"}
            </Button>
          </form>
      </div>
    </div>
  );
}
