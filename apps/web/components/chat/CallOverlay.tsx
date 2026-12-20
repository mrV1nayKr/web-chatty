"use client";

import { useCallStore, formatSeconds } from "@/store/call";
import { Phone, PhoneOff, Mic, MicOff } from "lucide-react";

export function CallOverlay() {
  const status = useCallStore((s) => s.status);
  const peer = useCallStore((s) => s.peer);
  const muted = useCallStore((s) => s.muted);
  const seconds = useCallStore((s) => s.seconds);
  const notice = useCallStore((s) => s.notice);
  const acceptCall = useCallStore((s) => s.acceptCall);
  const rejectCall = useCallStore((s) => s.rejectCall);
  const endCall = useCallStore((s) => s.endCall);
  const toggleMute = useCallStore((s) => s.toggleMute);

  if (status === "idle" && !notice) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
      {notice && status === "idle" && (
        <div className="pointer-events-auto rounded-full border border-line bg-surface-2 px-4 py-2 text-sm text-zinc-200 shadow-xl">
          {notice}
        </div>
      )}

      {status === "incoming" && peer && (
        <div className="pointer-events-auto w-[calc(100vw-2rem)] max-w-xs rounded-2xl sm:w-80 sm:max-w-none border border-line bg-surface-2 p-5 text-center shadow-2xl">
          <div className="mx-auto flex h-16 w-16 animate-pulse items-center justify-center rounded-full bg-white text-2xl">
            <Phone className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-white">Incoming call</p>
          <p className="text-lg font-bold text-white">{peer.username}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              onClick={rejectCall}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-700 text-xl text-white hover:bg-zinc-600"
              title="Decline"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
            <button
              onClick={() => void acceptCall()}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-xl text-black hover:bg-zinc-200"
              title="Accept"
            >
              <Phone className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}

      {(status === "outgoing" || status === "active") && peer && (
        <div className="pointer-events-auto flex w-[calc(100vw-2rem)] max-w-sm items-center sm:w-96 sm:max-w-none gap-4 rounded-2xl border border-line bg-surface-2 p-4 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-700 text-sm font-bold">
            {peer.username.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{peer.username}</p>
            <p className="text-xs text-zinc-400">
              {status === "outgoing" ? "Calling…" : formatSeconds(seconds)}
            </p>
          </div>
          <button
            onClick={toggleMute}
            className={`rounded-full p-2.5 text-sm transition ${
              muted ? "bg-white text-black" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
            title={muted ? "Unmute" : "Mute"}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            onClick={endCall}
            className="rounded-full bg-white p-2.5 text-sm text-black hover:bg-zinc-200"
            title="End call"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
