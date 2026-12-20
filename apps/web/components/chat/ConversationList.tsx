"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { useChatStore } from "@/store/chat";
import type { ConversationDTO } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { StatusDot } from "@/components/ui/StatusDot";
import { GroupAvatar } from "./GroupAvatar";
import { CreateGroupModal } from "./CreateGroupModal";

function formatTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function ConversationList() {
  const conversations = useChatStore((s) => s.conversations);
  const activeId = useChatStore((s) => s.activeConversationId);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const me = useAuthStore((s) => s.user);
  const [showCreateGroup, setShowCreateGroup] = useState(false);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
        <span className="text-sm font-semibold text-white">Messages</span>
        <button
          onClick={() => setShowCreateGroup(true)}
          className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          title="Create a group"
        >
          <Users className="h-3.5 w-3.5" /> New group
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="p-4 text-sm text-zinc-500">
            No conversations yet. Start a new message or create a group.
          </div>
        ) : (
          conversations.map((c) => (
            <ConversationItem
              key={c.id}
              convo={c}
              meId={me?.id ?? ""}
              active={c.id === activeId}
              onClick={() => void selectConversation(c.id)}
            />
          ))
        )}
      </div>

      {showCreateGroup && <CreateGroupModal onClose={() => setShowCreateGroup(false)} />}
    </div>
  );
}

function ConversationItem({
  convo,
  meId,
  active,
  onClick,
}: {
  convo: ConversationDTO;
  meId: string;
  active: boolean;
  onClick: () => void;
}) {
  const isGroup = convo.type === "group";
  const other = convo.participants.find((p) => p.id !== meId) ?? convo.participants[0];
  const typing = useChatStore((s) => s.typing[convo.id]);
  const someoneTyping = typing?.some((t) => t.userId !== meId);

  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${
        active ? "bg-zinc-800" : "hover:bg-zinc-800/60"
      }`}
    >
      <div className="relative shrink-0">
        {isGroup ? (
          <GroupAvatar name={convo.name} avatar={convo.avatar} size="md" />
        ) : (
          <>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-700 text-sm font-bold">
              {other?.username.slice(0, 2).toUpperCase()}
            </div>
            <StatusDot status={other?.status} />
            <span className="sr-only">{other?.status ?? "offline"}</span>
          </>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between">
          <span className="truncate text-sm font-medium text-white">
            {isGroup ? convo.name ?? "Group" : other?.username ?? "Unknown"}
          </span>
          <span className="ml-2 flex shrink-0 items-center gap-2">
            {(convo.unreadCount ?? 0) > 0 && (
              <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-black">
                {convo.unreadCount}
              </span>
            )}
            <span className="text-xs text-zinc-500">{formatTime(convo.lastMessage?.createdAt ?? convo.updatedAt)}</span>
          </span>
        </div>
        <p className={`truncate text-xs ${someoneTyping ? "text-zinc-100" : "text-zinc-500"}`}>
          {someoneTyping
            ? "typing…"
            : convo.lastMessage
              ? `${convo.lastMessage.senderUsername ? `${convo.lastMessage.senderUsername}: ` : ""}${convo.lastMessage.content}`
              : isGroup
                ? "Start the conversation"
                : "Say hi!"}
        </p>
      </div>
    </button>
  );
}
