"use client";

import { useState, type FormEvent } from "react";
import type { FriendDTO } from "@chatty/shared";
import { useFriendsStore } from "@/store/friends";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";

/** Pick friends (not already in the group) to add to a group. */
export function AddGroupMembersModal({
  groupName,
  existingMemberIds,
  onAdd,
  onClose,
}: {
  groupName: string;
  existingMemberIds: Set<string>;
  onAdd: (userIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const friends = useFriendsStore((s) => s.friends);
  const loaded = useFriendsStore((s) => s.loaded);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!loaded) void useFriendsStore.getState().loadAll();

  const candidates = friends.filter((f) => !existingMemberIds.has(f.user.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (selected.size === 0) return;
    setError("");
    setLoading(true);
    try {
      await onAdd([...selected]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add members");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add members</DialogTitle>
          <DialogDescription>Only your friends can be added to {groupName}.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
            {candidates.length === 0 ? (
              <p className="p-4 text-sm text-zinc-500">No friends available to add.</p>
            ) : (
              candidates.map((f: FriendDTO) => {
                const isSelected = selected.has(f.user.id);
                return (
                  <button
                    key={f.user.id}
                    type="button"
                    onClick={() => toggle(f.user.id)}
                    className={`flex w-full items-center gap-3 px-3 py-2 text-left transition ${
                      isSelected ? "bg-white/10" : "hover:bg-zinc-800/60"
                    }`}
                  >
                    <Avatar user={f.user} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm text-white">{f.user.username}</span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                        isSelected ? "border-white bg-white text-black" : "border-zinc-600 text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {error && <p className="text-sm text-zinc-300">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading || selected.size === 0}>
            {loading ? "Adding…" : `Add ${selected.size || ""} member${selected.size === 1 ? "" : "s"}`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
