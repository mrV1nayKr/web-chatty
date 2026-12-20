"use client";

import { create } from "zustand";
import type { ServerDTO } from "@chatty/shared";
import { api } from "@/lib/api";

interface ServersState {
  servers: ServerDTO[];
  activeServerId: string | null;
  loading: boolean;
  loadServers: () => Promise<void>;
  selectServer: (id: string | null) => void;
  createServer: (name: string) => Promise<ServerDTO>;
  createChannel: (serverId: string, name: string, type: "text" | "voice") => Promise<void>;
  joinServer: (serverId: string) => Promise<void>;
  leaveServer: (serverId: string) => Promise<void>;
  refreshServer: (serverId: string) => Promise<void>;
}

export const useServersStore = create<ServersState>((set, get) => ({
  servers: [],
  activeServerId: null,
  loading: false,

  loadServers: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get<{ servers: ServerDTO[] }>("/servers");
      set({ servers: data.servers });
    } finally {
      set({ loading: false });
    }
  },

  selectServer: (id) => set({ activeServerId: id }),

  createServer: async (name) => {
    const { data } = await api.post<{ server: ServerDTO }>("/servers", { name });
    set((s) => ({ servers: [...s.servers, data.server], activeServerId: data.server.id }));
    return data.server;
  },

  createChannel: async (serverId, name, type) => {
    await api.post(`/servers/${serverId}/channels`, { name, type });
    await get().refreshServer(serverId);
  },

  joinServer: async (serverId) => {
    const { data } = await api.post<{ server: ServerDTO }>("/servers/join", { serverId });
    set((s) => ({
      servers: s.servers.some((x) => x.id === data.server.id)
        ? s.servers.map((x) => (x.id === data.server.id ? data.server : x))
        : [...s.servers, data.server],
      activeServerId: data.server.id,
    }));
  },

  leaveServer: async (serverId) => {
    await api.post(`/servers/${serverId}/leave`);
    set((s) => ({
      servers: s.servers.filter((x) => x.id !== serverId),
      activeServerId: s.activeServerId === serverId ? null : s.activeServerId,
    }));
  },

  refreshServer: async (serverId) => {
    const { data } = await api.get<{ server: ServerDTO }>(`/servers/${serverId}`);
    set((s) => ({
      servers: s.servers.map((x) => (x.id === serverId ? data.server : x)),
    }));
  },
}));
