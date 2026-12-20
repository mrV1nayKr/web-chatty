"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useChatStore } from "@/store/chat";

export function MessageInput() {
  const [content, setContent] = useState("");
  const sendMessage = useChatStore((s) => s.sendMessage);
  const emitTyping = useChatStore((s) => s.emitTyping);
  const replyTo = useChatStore((s) => s.replyTo);
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const messages = useChatStore((s) => s.messages);

  const replyTarget = replyTo
    ? Object.values(messages).flat().find((m) => m.id === replyTo.id) ?? replyTo
    : null;

  function onChange(value: string) {
    setContent(value);
    if (value.trim()) emitTyping(true);
  }

  async function submit() {
    const text = content.trim();
    if (!text) return;
    setContent("");
    await sendMessage(text, replyTo?.id);
    setReplyTo(null);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape" && replyTo) setReplyTo(null);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submit();
  }

  return (
    <form onSubmit={onSubmit} className="border-t border-zinc-800 p-3">
      {replyTarget && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-brand-400">Replying to {replyTarget.sender?.username}</p>
            <p className="truncate text-zinc-500">{replyTarget.content}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="ml-2 text-zinc-500 hover:text-white">
            ✕
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          value={content}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Message…"
          rows={1}
          className="max-h-40 flex-1 resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-brand-500"
        />
        <button
          type="submit"
          disabled={!content.trim()}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </div>
      <p className="mt-1 text-right text-xs text-zinc-600">Enter to send · Shift+Enter for newline</p>
    </form>
  );
}
