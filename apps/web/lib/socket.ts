"use client";

import { io, type Socket } from "socket.io-client";
import { SOCKET_EVENTS } from "@chatty/shared";
import { getSupabase } from "@/lib/supabase";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

let socket: Socket | null = null;
let listenersBound = false;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_URL, {
      transports: ["websocket", "polling"],
      autoConnect: false,
    });
  }
  return socket;
}

/** Connect the singleton socket with the current Supabase access token. */
export async function connectSocket(bindListeners: (s: Socket) => void): Promise<Socket> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not authenticated");

  // (re)create the socket so a refreshed token is always used
  socket?.disconnect();
  socket = io(API_URL, {
    auth: { token },
    transports: ["websocket", "polling"],
    autoConnect: false,
  });
  listenersBound = false;

  if (!listenersBound) {
    listenersBound = true;
    bindListeners(socket);
  }
  socket.connect();
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  listenersBound = false;
}

export { SOCKET_EVENTS };
