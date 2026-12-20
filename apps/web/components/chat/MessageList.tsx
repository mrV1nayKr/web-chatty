"use client";

import { useRef, useState } from "react";
import type { Message, PublicUser } from "@chatty/shared";
import { useChatStore } from "@/store/chat";
import { useAuthStore } from "@/store/auth";
import { SERVER_URL } from "@/lib/api";
import { VoiceMessage } from "@/components/chat/VoiceMessage";
import { Reply, Pencil, Trash2, Paperclip } from "lucide-react";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];
const EMPTY_MESSAGES: Message[] = [];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MessageList({ conversationId }: { conversationId: string }) {
  const messages = useChatStore((s) => s.messages[conversationId]) ?? EMPTY_MESSAGES;
  const hasMore = useChatStore((s) => s.hasMore[conversationId]);
  const loading = useChatStore((s) => s.loadingMessages[conversationId]);
  const loadOlderMessages = useChatStore((s) => s.loadOlderMessages);
  const scrollRef = useRef<HTMLDivElement>(null);

  async function onScroll() {
    const el = scrollRef.current;
    if (el && el.scrollTop < 60 && hasMore) {
      const prevHeight = el.scrollHeight;
      await loadOlderMessages(conversationId);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    }
  }

  return (
    <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto px-4 py-3">
      {loading && <p className="py-4 text-center text-xs text-zinc-500">Loading…</p>}
      {!loading && messages.length === 0 && (
        <p className="py-8 text-center text-sm text-zinc-500">No messages yet. Say hello!</p>
      )}
      {messages.map((m) => (
        <MessageItem key={m.id} message={m} />
      ))}
    </div>
  );
}

function MessageItem({ message: m }: { message: Message }) {
  const meId = useAuthStore((s) => s.user?.id ?? "");
  const messages = useChatStore((s) => s.messages[m.conversationId]) ?? EMPTY_MESSAGES;
  const replyToMessage = useChatStore((s) => s.replyTo);
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const editMessage = useChatStore((s) => s.editMessage);
  const deleteMessage = useChatStore((s) => s.deleteMessage);
  const toggleReaction = useChatStore((s) => s.toggleReaction);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(m.content);
  const [showReactions, setShowReactions] = useState(false);
  const isOwn = m.senderId === meId;
  const replied = m.replyTo ? messages.find((x) => x.id === m.replyTo) : undefined;
  const sender = m.sender as PublicUser | undefined;

  async function saveEdit() {
    const content = editContent.trim();
    if (content && content !== m.content) await editMessage(m.id, content);
    setEditing(false);
  }

  return (
    <div className="group relative flex gap-3 py-1.5 hover:bg-zinc-900/50">
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold">
        {(sender?.username ?? "?").slice(0, 2).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-white">{sender?.username ?? "Unknown"}</span>
          <span className="text-xs text-zinc-500">
            {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          {m.isEdited && <span className="text-xs text-zinc-600">(edited)</span>}
          {isOwn && m.readBy.length > 1 && <span className="text-xs text-zinc-300">Seen</span>}
        </div>

        {replied && (
          <div className="mt-0.5 border-l-2 border-zinc-700 pl-2 text-xs text-zinc-500">
            <span className="font-medium text-zinc-400">{replied.sender?.username}: </span>
            {replied.content.slice(0, 80)}
          </div>
        )}

        {editing ? (
          <div className="mt-1 flex gap-2">
            <input
              autoFocus
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveEdit();
                if (e.key === "Escape") setEditing(false);
              }}
              className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm"
            />
            <button onClick={() => void saveEdit()} className="text-xs text-zinc-200 hover:underline">
              Save
            </button>
            <button onClick={() => setEditing(false)} className="text-xs text-zinc-500 hover:underline">
              Cancel
            </button>
          </div>
        ) : (
          <>
            {m.content && <p className="whitespace-pre-wrap break-words text-sm text-zinc-200">{m.content}</p>}
            {m.attachments.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-2">
                {m.attachments.map((a) =>
                  a.mimeType.startsWith("audio/") ? (
                    <VoiceMessage key={a.url} url={a.url} />
                  ) : a.mimeType.startsWith("image/") ? (
                    <a
                      key={a.url}
                      href={`${SERVER_URL}${a.url}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-lg border border-zinc-700"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`${SERVER_URL}${a.url}`} alt={a.name} className="max-h-64 max-w-xs object-cover" />
                    </a>
                  ) : (
                    <a
                      key={a.url}
                      href={`${SERVER_URL}${a.url}`}
                      download={a.name}
                      className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-xs text-zinc-200 hover:border-zinc-500"
                    >
                      <Paperclip className="h-4 w-4" />
                      <span className="max-w-40 truncate">{a.name}</span>
                      <span className="text-zinc-500">{formatBytes(a.size)}</span>
                    </a>
                  )
                )}
              </div>
            )}
          </>
        )}

        {m.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => (
              <button
                key={r.emoji}
                onClick={() => void toggleReaction(m.id, r.emoji)}
                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                  r.userIds.includes(meId)
                    ? "border-zinc-400 bg-white/10 text-zinc-100"
                    : "border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500"
                }`}
              >
                {r.emoji} {r.userIds.length}
              </button>
            ))}
          </div>
        )}
      </div>

      {!editing && (
        <div className="absolute -top-2 right-2 hidden gap-1 rounded-md border border-zinc-700 bg-zinc-800 p-0.5 shadow group-hover:flex">
          <button
            onClick={() => void toggleReaction(m.id, "👍")}
            className="rounded px-1.5 py-0.5 text-xs hover:bg-zinc-700"
            title="React 👍"
          >
            👍
          </button>
          <button
            onClick={() => setShowReactions((v) => !v)}
            className="rounded px-1.5 py-0.5 text-xs hover:bg-zinc-700"
            title="More reactions"
          >
            😀+
          </button>
          <button
            onClick={() => setReplyTo(replyToMessage?.id === m.id ? null : m)}
            className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-white"
            title="Reply"
          >
            <Reply className="h-3.5 w-3.5" />
          </button>
          {isOwn && (
            <>
              <button
                onClick={() => {
                  setEditContent(m.content);
                  setEditing(true);
                }}
                className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-white"
                title="Edit"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  if (confirm("Delete this message?")) void deleteMessage(m.id);
                }}
                className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      )}

      {showReactions && (
        <div className="absolute right-2 top-8 z-10 flex gap-1 rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 shadow-lg">
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              onClick={() => {
                void toggleReaction(m.id, e);
                setShowReactions(false);
              }}
              className="rounded p-1 text-lg hover:bg-zinc-700"
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
