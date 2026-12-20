"use client";

import { useState, type FormEvent } from "react";
import { useServersStore } from "@/store/servers";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export function CreateServerModal({ onClose }: { onClose: () => void }) {
  const createServer = useServersStore((s) => s.createServer);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await createServer(name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Create a Server</DialogTitle>
          <DialogDescription>Your space for communities</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-zinc-400">Server name</label>
            <Input required minLength={2} maxLength={64} value={name} onChange={(e) => setName(e.target.value)} placeholder="My Community" autoFocus />
          </div>
          {error && <p className="text-sm text-zinc-300">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading || name.trim().length < 2}>
            {loading ? "Creating…" : "Create Server"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
