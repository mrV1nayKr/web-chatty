"use client";

import { useChatStore } from "@/store/chat";
import type { ConversationDTO } from "@/lib/types";
import { useAuthStore } from "@/store/auth";

function formatTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function StatusDot({ status }: { status?: string }) {
  const color =
    status === "online" ? "bg-green-500" : status === "idle" ? "bg-yellow-500" : status === "dnd" ? "bg-red-500" : "bg-zinc-600";
  return <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-zinc-900 ${color}`} />;
}

export function ConversationList() {
  const conversations = useChatStore((s) => s.conversations);
  const activeId = useChatStore((s) => s.activeConversationId);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const me = useAuthStore((s) => s.user);

  if (conversations.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto p-4 text-sm text-zinc-500">
        No conversations yet. Start a new message to chat with someone.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {conversations.map((c) => (
        <ConversationItem
          key={c.id}
          convo={c}
          meId={me?.id ?? ""}
          active={c.id === activeId}
          onClick={() => void selectConversation(c.id)}
        />
      ))}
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
      <div className="relative">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-700 text-sm font-bold">
          {other?.username.slice(0, 2).toUpperCase()}
        </div>
        <StatusDot status={other?.status} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between">
          <span className="truncate text-sm font-medium text-white">{other?.username ?? "Unknown"}</span>
          <span className="ml-2 shrink-0 text-xs text-zinc-500">{formatTime(convo.lastMessage?.createdAt ?? convo.updatedAt)}</span>
        </div>
        <p className={`truncate text-xs ${someoneTyping ? "text-brand-400" : "text-zinc-500"}`}>
          {someoneTyping
            ? "typing…"
            : convo.lastMessage
              ? `${convo.lastMessage.senderUsername ? `${convo.lastMessage.senderUsername}: ` : ""}${convo.lastMessage.content}`
              : "Say hi!"}
        </p>
      </div>
    </button>
  );
}
