"use client";

import { useRef, useState, useEffect, type FormEvent, type KeyboardEvent } from "react";
import type { Attachment } from "@chatty/shared";
import { useChatStore } from "@/store/chat";
import { api } from "@/lib/api";
import { Paperclip, Mic, Check, X } from "lucide-react";

interface PendingFile {
  file: File;
  preview?: string;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const VOICE_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

function voiceMimeType(): { mime: string; ext: string } {
  for (const mime of VOICE_MIME_CANDIDATES) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
      return { mime, ext: mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm" };
    }
  }
  return { mime: "", ext: "webm" };
}

export function MessageInput() {
  const [content, setContent] = useState("");
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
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

  function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const next = [...pending];
    for (const file of Array.from(files).slice(0, 10 - pending.length)) {
      next.push({
        file,
        preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      });
    }
    setPending(next);
    if (fileInput.current) fileInput.current.value = "";
  }

  function removePending(index: number) {
    setPending((p) => {
      const item = p[index];
      if (item?.preview) URL.revokeObjectURL(item.preview);
      return p.filter((_, i) => i !== index);
    });
  }

  async function uploadAll(): Promise<Attachment[]> {
    const results: Attachment[] = [];
    for (const { file } of pending) {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ attachment: Attachment }>("/upload", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      results.push(data.attachment);
    }
    return results;
  }

  async function submit() {
    const text = content.trim();
    if (!text && pending.length === 0) return;
    setUploading(true);
    try {
      const attachments = pending.length ? await uploadAll() : undefined;
      setContent("");
      setPending([]);
      await sendMessage(text, replyTo?.id, attachments);
      setReplyTo(null);
    } catch {
      // keep pending files so the user can retry
    } finally {
      setUploading(false);
    }
  }

  function stopRecordingTimer() {
    if (recordTimer.current) clearInterval(recordTimer.current);
    recordTimer.current = null;
  }

  useEffect(() => () => stopRecordingTimer(), []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const { mime, ext } = voiceMimeType();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      cancelledRef.current = false;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);
        stopRecordingTimer();
        if (!cancelledRef.current) void sendVoice(blob, ext);
      };
      recorderRef.current = rec;
      rec.start();
      setRecordSeconds(0);
      setRecording(true);
      recordTimer.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      alert("Microphone access denied");
    }
  }

  function stopAndSendRecording() {
    cancelledRef.current = false;
    recorderRef.current?.stop();
    recorderRef.current = null;
  }

  function cancelRecording() {
    cancelledRef.current = true;
    recorderRef.current?.stop();
    recorderRef.current = null;
    chunksRef.current = [];
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
    stopRecordingTimer();
  }

  async function sendVoice(blob: Blob, ext: string) {
    if (blob.size < 100) return; // cancelled or empty
    const type = blob.type || "audio/webm";
    const file = new File([blob], `voice-message.${ext}`, { type });
    try {
      setUploading(true);
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ attachment: Attachment }>("/upload", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await sendMessage("", undefined, [data.attachment]);
    } catch {
      // upload failed — user can retry by recording again
    } finally {
      setUploading(false);
    }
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

  const canSend = (content.trim().length > 0 || pending.length > 0) && !uploading;

  return (
    <form onSubmit={onSubmit} className="border-t border-zinc-800 p-3">
      {replyTarget && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-zinc-200">Replying to {replyTarget.sender?.username}</p>
            <p className="truncate text-zinc-500">{replyTarget.content || "📎 attachment"}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="ml-2 text-zinc-500 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {pending.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {pending.map((p, i) => (
            <div key={`${p.file.name}-${i}`} className="relative flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5">
              {p.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.preview} alt={p.file.name} className="h-10 w-10 rounded object-cover" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded bg-zinc-800 text-lg">📎</span>
              )}
              <div className="max-w-32">
                <p className="truncate text-xs text-zinc-200">{p.file.name}</p>
                <p className="text-[10px] text-zinc-500">{formatSize(p.file.size)}</p>
              </div>
              <button
                type="button"
                onClick={() => removePending(i)}
                className="ml-1 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        {recording ? (
          <>
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-line-strong bg-surface-2 px-3 py-2">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
              <span className="text-sm text-zinc-200">Recording {Math.floor(recordSeconds / 60)}:{(recordSeconds % 60).toString().padStart(2, "0")}</span>
            </div>
            <button
              type="button"
              onClick={stopAndSendRecording}
              title="Send voice message"
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-zinc-200"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cancelRecording}
              title="Discard"
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-700"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              title="Attach files"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-400 transition hover:border-zinc-500 hover:text-white"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void startRecording()}
              title="Record voice message"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-400 transition hover:border-zinc-500 hover:text-white"
            >
              <Mic className="h-4 w-4" />
            </button>
            <textarea
              value={content}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={uploading ? "Uploading…" : "Message…"}
              rows={1}
              className="max-h-40 flex-1 resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400"
            />
            <button
              type="submit"
              disabled={!canSend}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? "…" : "Send"}
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-right text-xs text-zinc-600">Enter to send · Shift+Enter for newline · 📎 files · 🎤 voice</p>
    </form>
  );
}
