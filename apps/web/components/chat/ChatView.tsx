"use client";

import { useEffect, useRef } from "react";
import { useChatStore } from "@/store/chat";
import { useAuthStore } from "@/store/auth";
import { MessageList } from "@/components/chat/MessageList";
import { MessageInput } from "@/components/chat/MessageInput";

export function ChatView() {
  const activeId = useChatStore((s) => s.activeConversationId);
  const convo = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId));
  const me = useAuthStore((s) => s.user);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messages = useChatStore((s) => (activeId ? s.messages[activeId] : undefined));

  const other = convo?.participants.find((p) => p.id !== me?.id) ?? convo?.participants[0];
  const typing = useChatStore((s) => (activeId ? s.typing[activeId] : undefined));
  const typingOthers = typing?.filter((t) => t.userId !== me?.id) ?? [];

  // scroll to bottom on new messages / conversation switch
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages?.length, activeId]);

  if (!convo || !activeId) return null;

  const isChannel = convo.type === "channel";

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
        {isChannel ? (
          <>
            <span className="text-xl text-zinc-500">#</span>
            <div>
              <h2 className="text-sm font-semibold text-white">{convo.name ?? "channel"}</h2>
              <p className="text-xs text-zinc-500">Server channel</p>
            </div>
          </>
        ) : (
          <>
            <div className="relative">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold">
                {other?.username.slice(0, 2).toUpperCase()}
              </div>
              <span
                className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-zinc-950 ${
                  other?.status === "online" ? "bg-green-500" : "bg-zinc-600"
                }`}
              />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{other?.username ?? "Chat"}</h2>
              <p className="text-xs text-zinc-500">
                {other?.status === "online"
                  ? "Online"
                  : other?.lastSeen
                    ? `Last seen ${new Date(other.lastSeen).toLocaleString()}`
                    : "Offline"}
              </p>
            </div>
          </>
        )}
      </header>

      {/* Messages */}
      <MessageList conversationId={activeId} />

      {/* Typing indicator */}
      <div className="h-6 px-4">
        {typingOthers.length > 0 && (
          <p className="text-xs text-zinc-500">
            {typingOthers.map((t) => t.username).join(", ")} {typingOthers.length === 1 ? "is" : "are"} typing…
          </p>
        )}
      </div>

      <MessageInput />
      <div ref={bottomRef} />
    </div>
  );
}
