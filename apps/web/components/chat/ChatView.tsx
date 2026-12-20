"use client";

import { useEffect, useRef, useState } from "react";
import { useChatStore } from "@/store/chat";
import { useAuthStore } from "@/store/auth";
import { useCallStore } from "@/store/call";
import { Phone, Users } from "lucide-react";
import { MessageList } from "@/components/chat/MessageList";
import { MessageInput } from "@/components/chat/MessageInput";
import { GroupAvatar } from "@/components/chat/GroupAvatar";
import { GroupMembersPanel } from "@/components/chat/GroupMembersPanel";
import { GroupSettingsModal } from "@/components/chat/GroupSettingsModal";
import { Avatar } from "@/components/ui/Avatar";

export function ChatView() {
  const activeId = useChatStore((s) => s.activeConversationId);
  const convo = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId));
  const me = useAuthStore((s) => s.user);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messages = useChatStore((s) => (activeId ? s.messages[activeId] : undefined));
  const presence = useChatStore((s) => s.presence);

  const other = convo?.participants.find((p) => p.id !== me?.id) ?? convo?.participants[0];
  const typing = useChatStore((s) => (activeId ? s.typing[activeId] : undefined));
  const callStatus = useCallStore((s) => s.status);
  const callPeer = useCallStore((s) => s.peer);
  const startCall = useCallStore((s) => s.startCall);
  const typingOthers = typing?.filter((t) => t.userId !== me?.id) ?? [];
  const selectConversation = useChatStore((s) => s.selectConversation);

  const [membersOpen, setMembersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // reset panels on conversation switch
  useEffect(() => {
    setMembersOpen(false);
    setSettingsOpen(false);
  }, [activeId]);

  // scroll to bottom on new messages / conversation switch
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages?.length, activeId]);

  if (!convo || !activeId) return null;

  const isChannel = convo.type === "channel";
  const isGroup = convo.type === "group";
  const isDm = convo.type === "dm";
  const inCallWithOther = callStatus !== "idle" && callPeer?.id === other?.id;
  const busyWithSomeone = callStatus !== "idle" && callPeer?.id !== other?.id;

  return (
    <div className="flex h-full min-w-0">
      <div className="flex h-full min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-3">
          <button
            onClick={() => void selectConversation(null)}
            className="rounded-md px-2 py-1 text-lg text-zinc-400 hover:bg-zinc-800 hover:text-white md:hidden"
            aria-label="Back to conversations"
          >
            ←
          </button>
          {isChannel ? (
            <>
              <span className="text-xl text-zinc-500">#</span>
              <div>
                <h2 className="text-sm font-semibold text-white">{convo.name ?? "channel"}</h2>
                <p className="text-xs text-zinc-500">Server channel</p>
              </div>
            </>
          ) : isGroup ? (
            <>
              <GroupAvatar name={convo.name} avatar={convo.avatar} size="sm" />
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-white">{convo.name ?? "Group"}</h2>
                <p className="text-xs text-zinc-500">{convo.memberCount ?? convo.participants.length} members</p>
              </div>
            </>
          ) : (
            <>
              <div className="relative">
                {other ? (
                  <Avatar user={other} size="sm" showStatus={false} className="h-9 w-9 text-xs" />
                ) : (
                  <div className="h-9 w-9 rounded-full bg-zinc-700" />
                )}
                <span
                  className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-zinc-950 ${
                    other?.status === "online" ? "bg-white" : "bg-zinc-600"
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

          {isGroup && (
            <button
              onClick={() => setMembersOpen((v) => !v)}
              title="Group members"
              className={`ml-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition ${
                membersOpen ? "bg-white/15 text-white" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Members</span>
            </button>
          )}

          {isDm && other && (
            <button
              onClick={() => {
                if (inCallWithOther) return;
                void startCall(other.id, other.username);
              }}
              disabled={busyWithSomeone}
              title={inCallWithOther ? "In call" : busyWithSomeone ? "Finish your current call first" : "Start voice call"}
              className={`rounded-full p-2.5 text-sm transition ${
                isGroup ? "" : "ml-auto"
              } ${
                inCallWithOther
                  ? "bg-white/15 text-white"
                  : busyWithSomeone
                    ? "cursor-not-allowed bg-zinc-800/50 text-zinc-600"
                    : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white"
              }`}
            >
              <Phone className="h-4 w-4" />
            </button>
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

      {/* Group side panel */}
      {isGroup && membersOpen && (
        <GroupMembersPanel
          group={convo}
          presence={presence}
          onClose={() => setMembersOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {isGroup && settingsOpen && <GroupSettingsModal group={convo} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
