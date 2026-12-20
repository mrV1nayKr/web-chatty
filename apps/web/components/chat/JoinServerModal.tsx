"use client";

import { useState, type FormEvent } from "react";
import { useServersStore } from "@/store/servers";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Join a Server</DialogTitle>
          <DialogDescription>Enter the server ID shared with you</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-zinc-400">Server ID</label>
            <Input required value={serverId} onChange={(e) => setServerId(e.target.value)} placeholder="64-character id" autoFocus />
          </div>
          {error && <p className="text-sm text-zinc-300">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading || !serverId.trim()}>
            {loading ? "Joining…" : "Join Server"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
