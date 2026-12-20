"use client";

import { useState } from "react";
import { Crown, Shield, ShieldOff, UserMinus, UserPlus, LogOut, Settings2, ArrowRightLeft } from "lucide-react";
import { useChatStore } from "@/store/chat";
import { useAuthStore } from "@/store/auth";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { StatusDot } from "@/components/ui/StatusDot";
import type { ConversationDTO, PresenceInfo } from "@/lib/types";
import { GroupAvatar } from "./GroupAvatar";
import { AddGroupMembersModal } from "./AddGroupMembersModal";

export function GroupMembersPanel({
  group,
  presence,
  onClose,
  onOpenSettings,
}: {
  group: ConversationDTO;
  presence: Record<string, PresenceInfo>;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const me = useAuthStore((s) => s.user);
  const { removeGroupMember, leaveGroup, setGroupAdmin, transferGroupOwnership } = useChatStore();
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState("");

  const isOwner = me?.id === group.ownerId;
  const isAdmin = isOwner || (group.admins ?? []).includes(me?.id ?? "");
  const memberIds = new Set(group.participants.map((p) => p.id));

  const sorted = [...group.participants].sort((a, b) => {
    const rank = (id: string) => (id === group.ownerId ? 0 : (group.admins ?? []).includes(id) ? 1 : 2);
    return rank(a.id) - rank(b.id);
  });

  async function handleRemove(userId: string, username: string) {
    if (!window.confirm(`Remove ${username} from the group?`)) return;
    setError("");
    try {
      await removeGroupMember(group.id, userId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove member");
    }
  }

  async function handleLeave() {
    const label = group.participants.length <= 2 ? "Leave and delete this group?" : "Leave this group?";
    if (!window.confirm(label)) return;
    setError("");
    try {
      await leaveGroup(group.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to leave group");
    }
  }

  async function toggleAdmin(userId: string, isAdmin: boolean) {
    setError("");
    try {
      await setGroupAdmin(group.id, userId, isAdmin);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update admin");
    }
  }

  async function handleTransfer(userId: string, username: string) {
    if (!window.confirm(`Transfer ownership of ${group.name ?? "this group"} to ${username}? You will become a regular member.`)) return;
    setError("");
    try {
      await transferGroupOwnership(group.id, userId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to transfer ownership");
    }
  }

  return (
    <div className="flex h-full w-72 shrink-0 flex-col border-l border-line bg-surface-1 max-md:fixed max-md:inset-0 max-md:z-40 max-md:w-full max-md:border-l-0">
      {/* header */}
      <div className="flex items-center gap-3 border-b border-line p-4">
        <GroupAvatar name={group.name} avatar={group.avatar} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{group.name ?? "Group"}</p>
          <p className="text-xs text-zinc-500">{group.memberCount ?? group.participants.length} members</p>
        </div>
        {isAdmin && (
          <button onClick={onOpenSettings} title="Group settings" className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white">
            <Settings2 className="h-4 w-4" />
          </button>
        )}
        <button onClick={onClose} className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white" title="Close">
          ✕
        </button>
      </div>

      {error && <p className="border-b border-line bg-zinc-900 px-4 py-2 text-xs text-zinc-300">{error}</p>}

      {/* actions */}
      <div className="flex gap-2 border-b border-line p-3">
        {isAdmin && (
          <Button size="sm" variant="outline" className="flex-1" onClick={() => setShowAdd(true)}>
            <UserPlus className="h-3.5 w-3.5" /> Add members
          </Button>
        )}
      </div>

      {/* member list */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.map((u) => {
          const isMe = u.id === me?.id;
          const role = u.id === group.ownerId ? "owner" : (group.admins ?? []).includes(u.id) ? "admin" : "member";
          const live = presence[u.id];
          return (
            <div key={u.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-800/50">
              <div className="relative">
                <Avatar user={u} size="md" showStatus={false} />
                <StatusDot status={live?.status ?? u.status ?? "offline"} className="absolute -bottom-0.5 -right-0.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-white">
                  {u.username}
                  {isMe && <span className="text-zinc-500"> (you)</span>}
                </p>
                <p className="flex items-center gap-1 text-[11px] text-zinc-500">
                  {role === "owner" && <Crown className="h-3 w-3" />}
                  {role === "admin" && <Shield className="h-3 w-3" />}
                  {role}
                </p>
              </div>
              {isOwner && !isMe && (
                <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    onClick={() => toggleAdmin(u.id, role !== "admin")}
                    title={role === "admin" ? "Remove admin" : "Make admin"}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                  >
                    {role === "admin" ? <ShieldOff className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => handleTransfer(u.id, u.username)}
                    title="Transfer ownership"
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleRemove(u.id, u.username)}
                    title="Remove member"
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-white"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {isAdmin && !isOwner && !isMe && role === "member" && (
                <button
                  onClick={() => handleRemove(u.id, u.username)}
                  title="Remove member"
                  className="rounded p-1 text-zinc-400 opacity-0 hover:bg-zinc-700 hover:text-white group-hover:opacity-100"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* footer */}
      <div className="space-y-2 border-t border-line p-3">
        {isOwner && (
          <p className="text-[11px] text-zinc-500">
            Owner · {group.createdAt ? `created ${new Date(group.createdAt).toLocaleDateString()}` : ""}
          </p>
        )}
        <Button variant="ghost" size="sm" className="w-full text-zinc-300 hover:text-white" onClick={handleLeave}>
          <LogOut className="h-4 w-4" /> {isOwner && group.participants.length <= 2 ? "Leave & delete group" : "Leave group"}
        </Button>
      </div>

      {showAdd && (
        <AddGroupMembersModal
          groupName={group.name ?? "group"}
          existingMemberIds={memberIds}
          onAdd={async (userIds) => {
            await useChatStore.getState().addGroupMembers(group.id, userIds);
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  );
}
