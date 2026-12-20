"use client";

import { useRef, useState, type FormEvent } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { useChatStore } from "@/store/chat";
import { api } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { GroupAvatar } from "./GroupAvatar";
import type { ConversationDTO } from "@/lib/types";

export function GroupSettingsModal({
  group,
  onClose,
}: {
  group: ConversationDTO;
  onClose: () => void;
}) {
  const updateGroup = useChatStore((s) => s.updateGroup);
  const [name, setName] = useState(group.name ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(group.avatar ?? null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function pickAvatar(file: File | null) {
    setAvatarFile(file);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Name is required");
    setLoading(true);
    try {
      let avatar: string | null | undefined;
      if (avatarFile) {
        const form = new FormData();
        form.append("file", avatarFile);
        const { data } = await api.post<{ attachment: { url: string } }>("/upload", form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        avatar = data.attachment.url;
      }
      await updateGroup(group.id, { name: name.trim(), ...(avatar !== undefined ? { avatar } : {}) });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update group");
    } finally {
      setLoading(false);
    }
  }

  async function removeAvatar() {
    try {
      await updateGroup(group.id, { avatar: null });
      setAvatarUrl(null);
      setAvatarFile(null);
    } catch {
      /* ignore */
    }
  }

  const preview = avatarFile ? URL.createObjectURL(avatarFile) : avatarUrl;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Group settings</DialogTitle>
          <DialogDescription>Update the group&apos;s name and image.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => fileRef.current?.click()} className="group relative" title="Change image">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Group avatar" className="h-16 w-16 rounded-2xl object-cover" />
              ) : (
                <GroupAvatar name={name || "Group"} size="xl" className="h-16 w-16 text-xl" />
              )}
              <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/60 opacity-0 transition group-hover:opacity-100">
                <ImagePlus className="h-5 w-5 text-white" />
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickAvatar(e.target.files?.[0] ?? null)} />
            {avatarUrl && (
              <Button type="button" variant="ghost" size="sm" onClick={removeAvatar}>
                <Trash2 className="h-4 w-4" /> Remove image
              </Button>
            )}
          </div>
          <Input required maxLength={64} placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {error && <p className="text-sm text-zinc-300">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading || !name.trim()}>
            {loading ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
