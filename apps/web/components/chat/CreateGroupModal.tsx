"use client";

import { useRef, useState, type FormEvent } from "react";
import type { FriendDTO } from "@chatty/shared";
import { useFriendsStore } from "@/store/friends";
import { useChatStore } from "@/store/chat";
import { api, SERVER_URL } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { GroupAvatar } from "@/components/chat/GroupAvatar";
import { ImagePlus, X } from "lucide-react";

export function CreateGroupModal({ onClose }: { onClose: () => void }) {
  const friends = useFriendsStore((s) => s.friends);
  const loaded = useFriendsStore((s) => s.loaded);
  const createGroup = useChatStore((s) => s.createGroup);

  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Map<string, FriendDTO>>(new Map());
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!loaded) void useFriendsStore.getState().loadAll();

  function toggle(friend: FriendDTO) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(friend.user.id)) next.delete(friend.user.id);
      else next.set(friend.user.id, friend);
      return next;
    });
  }

  function pickAvatar(file: File | null) {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(file ? URL.createObjectURL(file) : null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Group name is required");
    if (selected.size === 0) return setError("Select at least one friend");
    setLoading(true);
    try {
      let avatar: string | undefined;
      if (avatarFile) {
        const form = new FormData();
        form.append("file", avatarFile);
        const { data } = await api.post<{ attachment: { url: string } }>("/upload", form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        avatar = data.attachment.url;
      }
      await createGroup({ name: name.trim(), memberIds: [...selected.keys()], avatar });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create a group</DialogTitle>
          <DialogDescription>Pick friends to add — you can invite more later.</DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          {/* Avatar + name */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative"
              title="Upload group image"
            >
              {avatarPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarPreview} alt="Group avatar" className="h-16 w-16 rounded-2xl object-cover" />
              ) : (
                <GroupAvatar name={name || "New Group"} size="xl" className="h-16 w-16 text-xl" />
              )}
              <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/60 opacity-0 transition group-hover:opacity-100">
                <ImagePlus className="h-5 w-5 text-white" />
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickAvatar(e.target.files?.[0] ?? null)}
            />
            <div className="flex-1">
              <Input
                required
                maxLength={64}
                placeholder="Group name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
              <p className="mt-1 text-xs text-zinc-500">{selected.size} friend{selected.size === 1 ? "" : "s"} selected</p>
            </div>
          </div>

          {/* Selected chips */}
          {selected.size > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[...selected.values()].map((f) => (
                <span
                  key={f.user.id}
                  className="flex items-center gap-1.5 rounded-full border border-line bg-surface-3 py-1 pl-1 pr-2 text-xs text-zinc-200"
                >
                  <Avatar user={f.user} size="sm" showStatus={false} />
                  {f.user.username}
                  <button type="button" onClick={() => toggle(f)} className="text-zinc-500 hover:text-white" aria-label={`Remove ${f.user.username}`}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Friend picker */}
          <div className="max-h-56 overflow-y-auto rounded-lg border border-line">
            {friends.length === 0 ? (
              <p className="p-4 text-sm text-zinc-500">No friends yet — add friends first.</p>
            ) : (
              friends.map((f) => {
                const isSelected = selected.has(f.user.id);
                return (
                  <button
                    key={f.user.id}
                    type="button"
                    onClick={() => toggle(f)}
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
          <Button type="submit" className="w-full" disabled={loading || selected.size === 0 || !name.trim()}>
            {loading ? "Creating…" : "Create group"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
