"use client";

import { create } from "zustand";
import type { Socket } from "socket.io-client";
import { SOCKET_EVENTS, type Ack, type PublicUser } from "@chatty/shared";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/store/auth";

export type CallStatus = "idle" | "outgoing" | "incoming" | "active";

interface CallPeer {
  id: string;
  username: string;
}

interface CallState {
  status: CallStatus;
  callId: string | null;
  peer: CallPeer | null;
  muted: boolean;
  seconds: number;
  notice: string | null; // transient banner: "missed", "busy", "disconnected"…

  startCall: (userId: string, username: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMute: () => void;

  _incoming: (callId: string, caller: CallPeer) => void;
  _accepted: (callId: string) => void;
  _rejected: (callId: string) => void;
  _busy: (callId: string) => void;
  _ended: (callId: string, reason: string) => void;
  _signal: (msg: { callId: string; from: string; type: string; payload: unknown }) => void;
}

/* ------------------------------ WebRTC plumbing ----------------------------- */

let pc: RTCPeerConnection | null = null;
let localStream: MediaStream | null = null;
let audioEl: HTMLAudioElement | null = null;
let iceServers: RTCIceServer[] | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let makingOffer = false;

function emitAck<T extends object>(socket: Socket, event: string, payload: object): Promise<T> {
  return new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (err: Error | null, res: T & Ack) => {
      resolve(err || !res?.ok ? ({} as T) : res);
    });
  });
}

function emitSignal(type: string, payload: unknown) {
  const callId = useCallStore.getState().callId;
  if (!callId) return;
  getSocket().emit(SOCKET_EVENTS.CALL_SIGNAL, { callId, type, payload });
}

async function getIceServers(): Promise<RTCIceServer[]> {
  if (iceServers) return iceServers;
  const { data } = await api.get<{ iceServers: RTCIceServer[] }>("/calls/ice-servers");
  iceServers = data.iceServers;
  return iceServers;
}

async function ensurePeerConnection(): Promise<RTCPeerConnection> {
  if (pc) return pc;
  const servers = await getIceServers();
  pc = new RTCPeerConnection({ iceServers: servers });

  pc.onicecandidate = (e) => {
    if (e.candidate) emitSignal("ice", e.candidate.toJSON());
  };
  pc.ontrack = (e) => {
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.autoplay = true;
    }
    audioEl.srcObject = e.streams[0] ?? null;
    void audioEl.play().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    const s = pc?.connectionState;
    if (s === "failed" || s === "disconnected" || s === "closed") {
      // give 'disconnected' a moment — it can recover; 'failed' is terminal
      if (s === "failed") useCallStore.getState().endCall();
    }
  };
  return pc;
}

async function getMic(): Promise<MediaStream> {
  if (localStream) return localStream;
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  return localStream;
}

async function cleanupPeer() {
  pc?.close();
  pc = null;
  makingOffer = false;
  localStream?.getTracks().forEach((t) => t.stop());
  localStream = null;
  if (audioEl) {
    audioEl.srcObject = null;
    audioEl = null;
  }
}

function startTimer() {
  stopTimer();
  timer = setInterval(() => {
    useCallStore.setState((s) => ({ seconds: s.seconds + 1 }));
  }, 1000);
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function resetCallState() {
  stopTimer();
  void cleanupPeer();
}

function formatSeconds(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export { formatSeconds };

/* --------------------------------- Store ----------------------------------- */

export const useCallStore = create<CallState>((set, get) => ({
  status: "idle",
  callId: null,
  peer: null,
  muted: false,
  seconds: 0,
  notice: null,

  startCall: async (userId, username) => {
    if (get().status !== "idle") return;
    const callId = crypto.randomUUID();
    set({ status: "outgoing", callId, peer: { id: userId, username }, muted: false, seconds: 0, notice: null });
    try {
      await getMic();
      const res = await emitAck<{ ok?: boolean }>(getSocket(), SOCKET_EVENTS.CALL_INVITE, { callId, userId });
      if (!(res as Ack).ok) {
        set({ status: "idle", callId: null, peer: null });
        resetCallState();
        set({ notice: "Could not start call" });
        setTimeout(() => set({ notice: null }), 4000);
      }
    } catch {
      set({ status: "idle", callId: null, peer: null, notice: "Microphone unavailable" });
      resetCallState();
      setTimeout(() => set({ notice: null }), 4000);
    }
  },

  acceptCall: async () => {
    const { callId } = get();
    if (!callId) return;
    try {
      await getMic();
      const res = await emitAck<Ack>(getSocket(), SOCKET_EVENTS.CALL_ACCEPT, { callId });
      if (!res.ok) throw new Error("accept failed");
      const conn = await ensurePeerConnection();
      const stream = await getMic();
      stream.getTracks().forEach((t) => conn.addTrack(t, stream));
      set({ status: "active", seconds: 0 });
      startTimer();
    } catch {
      get().endCall();
      set({ notice: "Could not join call" });
      setTimeout(() => set({ notice: null }), 4000);
    }
  },

  rejectCall: () => {
    const { callId } = get();
    if (callId) getSocket().emit(SOCKET_EVENTS.CALL_REJECT, { callId });
    set({ status: "idle", callId: null, peer: null });
  },

  endCall: () => {
    const { callId, status } = get();
    if (callId && (status === "active" || status === "outgoing")) {
      getSocket().emit(SOCKET_EVENTS.CALL_END, { callId, reason: "ended" });
    }
    resetCallState();
    set({ status: "idle", callId: null, peer: null, muted: false, seconds: 0 });
  },

  toggleMute: () => {
    const next = !get().muted;
    localStream?.getAudioTracks().forEach((t) => (t.enabled = !next));
    set({ muted: next });
  },

  _incoming: (callId, caller) => {
    if (get().status !== "idle") return; // busy — server already guards, this is belt & braces
    set({ status: "incoming", callId, peer: caller, notice: null });
  },

  _accepted: async (callId) => {
    if (get().callId !== callId || get().status !== "outgoing") return;
    try {
      const conn = await ensurePeerConnection();
      const stream = await getMic();
      stream.getTracks().forEach((t) => conn.addTrack(t, stream));
      makingOffer = true;
      const offer = await conn.createOffer();
      await conn.setLocalDescription(offer);
      makingOffer = false;
      emitSignal("offer", offer);
      set({ status: "active", seconds: 0 });
      startTimer();
    } catch {
      get().endCall();
      set({ notice: "Call failed" });
      setTimeout(() => set({ notice: null }), 4000);
    }
  },

  _rejected: (callId) => {
    if (get().callId !== callId) return;
    resetCallState();
    set({ status: "idle", callId: null, peer: null, notice: "Call declined" });
    setTimeout(() => set({ notice: null }), 4000);
  },

  _busy: (callId) => {
    if (get().callId !== callId) return;
    resetCallState();
    set({ status: "idle", callId: null, peer: null, notice: "User is busy" });
    setTimeout(() => set({ notice: null }), 4000);
  },

  _ended: (callId, reason) => {
    if (get().callId !== callId) return;
    resetCallState();
    const notice =
      reason === "disconnected" ? "Call disconnected" : reason === "missed" ? "Missed call" : "Call ended";
    set({ status: "idle", callId: null, peer: null, muted: false, seconds: 0, notice });
    setTimeout(() => set({ notice: null }), 4000);
  },

  _signal: async ({ callId, type, payload }) => {
    if (callId !== get().callId || !pc) return;
    try {
      if (type === "offer") {
        const offer = payload as RTCSessionDescriptionInit;
        const collision = makingOffer || pc.signalingState !== "stable";
        if (collision) {
          // polite peer rolls back — we are the caller so this shouldn't happen
          await pc.setLocalDescription({ type: "rollback" });
        }
        await pc.setRemoteDescription(offer);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emitSignal("answer", answer);
      } else if (type === "answer") {
        await pc.setRemoteDescription(payload as RTCSessionDescriptionInit);
      } else if (type === "ice") {
        try {
          await pc.addIceCandidate(payload as RTCIceCandidateInit);
        } catch {
          // candidate arrived before remote description — safe to drop in this simple flow
        }
      }
    } catch (err) {
      console.error("Call signal error:", err);
    }
  },
}));

export function bindCallSocketEvents(socket: Socket) {
  const store = useCallStore;
  socket.on(SOCKET_EVENTS.CALL_INCOMING, ({ callId, caller }: { callId: string; caller: CallPeer }) =>
    store.getState()._incoming(callId, caller)
  );
  socket.on(SOCKET_EVENTS.CALL_ACCEPTED, ({ callId }: { callId: string }) =>
    void store.getState()._accepted(callId)
  );
  socket.on(SOCKET_EVENTS.CALL_REJECTED, ({ callId }: { callId: string }) => store.getState()._rejected(callId));
  socket.on(SOCKET_EVENTS.CALL_BUSY, ({ callId }: { callId: string }) => store.getState()._busy(callId));
  socket.on(SOCKET_EVENTS.CALL_ENDED, ({ callId, reason }: { callId: string; reason: string }) =>
    store.getState()._ended(callId, reason)
  );
  socket.on(
    SOCKET_EVENTS.CALL_SIGNAL,
    (msg: { callId: string; from: string; type: string; payload: unknown }) =>
      void store.getState()._signal(msg)
  );
}
