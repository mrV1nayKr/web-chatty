"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/store/auth";
import { Avatar } from "@/components/ui/Avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

export function SettingsModal({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  const user = useAuthStore((s) => s.user);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    api
      .get<{ code: string }>("/users/invite")
      .then(({ data }) => setCode(data.code))
      .catch(() => {});
  }, []);

  async function copyCode() {
    if (!code) return;
    await navigator.clipboard.writeText(`${window.location.origin}/invite/${code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Manage your profile and account</DialogDescription>
        </DialogHeader>

        {/* Profile */}
        <div className="flex items-center gap-4 rounded-xl border border-line bg-surface-3 p-4">
          <Avatar user={user ?? { username: "?", status: "offline" }} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-white">{user?.username}</p>
            <p className="text-sm capitalize text-zinc-400">{user?.status ?? "offline"}</p>
          </div>
        </div>

        {/* Invite */}
        <div className="rounded-xl border border-line bg-surface-3 p-4">
          <p className="text-sm font-medium text-white">Your invite link</p>
          <p className="mt-0.5 text-xs text-zinc-500">Friends can use this to send you a friend request.</p>
          <Button onClick={() => void copyCode()} disabled={!code} className="mt-3 w-full">
            {copied ? "Copied!" : code ? "Copy invite link" : "Loading…"}
          </Button>
          {code && <p className="mt-2 truncate font-mono text-[11px] text-zinc-500">{code}</p>}
        </div>

        {/* Account */}
        <div className="rounded-xl border border-line bg-surface-3 p-4">
          <p className="text-sm font-medium text-white">Account</p>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Username</dt>
              <dd className="text-zinc-200">{user?.username}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Status</dt>
              <dd className="capitalize text-zinc-200">{user?.status ?? "offline"}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-zinc-600">
            Profile editing and notification preferences aren&apos;t available yet.
          </p>
        </div>

        {/* Danger zone */}
        <div className="rounded-xl border border-line bg-surface-3 p-4">
          <p className="text-sm font-medium text-white">Log out</p>
          {confirmLogout ? (
            <div className="mt-3 flex gap-2">
              <Button onClick={onLogout} className="flex-1">
                Yes, log out
              </Button>
              <Button variant="secondary" onClick={() => setConfirmLogout(false)} className="flex-1">
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setConfirmLogout(true)} className="mt-3 w-full">
              Log out of Chatty
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
