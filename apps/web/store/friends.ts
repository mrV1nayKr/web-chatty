"use client";

import { create } from "zustand";
import type { Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  type BlockedUserDTO,
  type FriendDTO,
  type FriendRequestDTO,
  type FriendRequestStatus,
  type PublicUser,
} from "@chatty/shared";
import { api } from "@/lib/api";

interface FriendsState {
  friends: FriendDTO[];
  incoming: FriendRequestDTO[];
  outgoing: FriendRequestDTO[];
  blocked: BlockedUserDTO[];
  loaded: boolean;

  loadAll: () => Promise<void>;
  sendRequest: (userId: string) => Promise<void>;
  acceptRequest: (requestId: string) => Promise<void>;
  rejectRequest: (requestId: string) => Promise<void>;
  cancelRequest: (requestId: string) => Promise<void>;
  removeFriend: (userId: string) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;

  _friendRequestReceived: (request: FriendRequestDTO) => void;
  _friendAccepted: (user: PublicUser) => void;
  _friendRemoved: (friendId: string) => void;
  _requestUpdate: (requestId: string, status: FriendRequestStatus | "cancelled") => void;
  _friendBlocked: (userId: string) => void;
}

export const useFriendsStore = create<FriendsState>((set, get) => ({
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  loaded: false,

  loadAll: async () => {
    const [friends, incoming, outgoing, blocked] = await Promise.all([
      api.get<{ friends: FriendDTO[] }>("/friends"),
      api.get<{ requests: FriendRequestDTO[] }>("/friends/requests"),
      api.get<{ requests: FriendRequestDTO[] }>("/friends/sent"),
      api.get<{ blocked: BlockedUserDTO[] }>("/users/blocked"),
    ]);
    set({
      friends: friends.data.friends,
      incoming: incoming.data.requests,
      outgoing: outgoing.data.requests,
      blocked: blocked.data.blocked,
      loaded: true,
    });
  },

  sendRequest: async (userId) => {
    const { data } = await api.post<{ request: FriendRequestDTO }>(`/friends/request/${userId}`);
    set((s) => ({
      outgoing: s.outgoing.some((r) => r.id === data.request.id)
        ? s.outgoing
        : [data.request, ...s.outgoing],
      incoming: s.incoming.filter((r) => r.requester.id !== userId),
    }));
  },

  acceptRequest: async (requestId) => {
    const req = get().incoming.find((r) => r.id === requestId);
    await api.post(`/friends/accept/${requestId}`);
    set((s) => ({
      incoming: s.incoming.filter((r) => r.id !== requestId),
      outgoing: s.outgoing.filter((r) => r.id !== requestId),
      friends: req
        ? s.friends.some((f) => f.user.id === req.requester.id)
          ? s.friends
          : [{ id: `local-${req.requester.id}`, user: req.requester, createdAt: new Date().toISOString() }, ...s.friends]
        : s.friends,
    }));
  },

  rejectRequest: async (requestId) => {
    await api.post(`/friends/reject/${requestId}`);
    set((s) => ({ incoming: s.incoming.filter((r) => r.id !== requestId) }));
  },

  cancelRequest: async (requestId) => {
    await api.delete(`/friends/request/${requestId}`);
    set((s) => ({ outgoing: s.outgoing.filter((r) => r.id !== requestId) }));
  },

  removeFriend: async (userId) => {
    await api.delete(`/friends/${userId}`);
    set((s) => ({ friends: s.friends.filter((f) => f.user.id !== userId) }));
  },

  blockUser: async (userId) => {
    await api.post(`/users/block/${userId}`);
    set((s) => ({
      friends: s.friends.filter((f) => f.user.id !== userId),
      incoming: s.incoming.filter((r) => r.requester.id !== userId && r.addressee.id !== userId),
      outgoing: s.outgoing.filter((r) => r.requester.id !== userId && r.addressee.id !== userId),
    }));
    await get().loadAll();
  },

  unblockUser: async (userId) => {
    await api.delete(`/users/block/${userId}`);
    set((s) => ({ blocked: s.blocked.filter((b) => b.user.id !== userId) }));
  },

  _friendRequestReceived: (request) =>
    set((s) => ({
      incoming: s.incoming.some((r) => r.id === request.id)
        ? s.incoming
        : [request, ...s.incoming],
      outgoing: s.outgoing.filter((r) => r.addressee.id !== request.requester.id),
    })),

  _friendAccepted: (user: PublicUser) =>
    set((s) => ({
      incoming: s.incoming.filter((r) => r.requester.id !== user.id && r.addressee.id !== user.id),
      outgoing: s.outgoing.filter((r) => r.requester.id !== user.id && r.addressee.id !== user.id),
      friends: s.friends.some((f) => f.user.id === user.id)
        ? s.friends
        : [{ id: `local-${user.id}`, user, createdAt: new Date().toISOString() }, ...s.friends],
    })),

  _friendRemoved: (friendId) =>
    set((s) => ({ friends: s.friends.filter((f) => f.user.id !== friendId) })),

  _requestUpdate: (requestId, status) =>
    set((s) => ({
      incoming: status === "cancelled" ? s.incoming.filter((r) => r.id !== requestId) : s.incoming,
      outgoing: s.outgoing.filter((r) => r.id !== requestId),
    })),

  _friendBlocked: (userId) =>
    set((s) => ({
      friends: s.friends.filter((f) => f.user.id !== userId),
      blocked: s.blocked.some((b) => b.user.id === userId)
        ? s.blocked
        : [{ id: `local-${userId}`, user: { id: userId } as PublicUser, createdAt: new Date().toISOString() }, ...s.blocked],
    })),
}));

export function bindFriendsSocketEvents(socket: Socket) {
  const store = useFriendsStore;

  socket.on(SOCKET_EVENTS.FRIEND_REQUEST, ({ request }: { request: FriendRequestDTO }) =>
    store.getState()._friendRequestReceived(request)
  );
  socket.on(SOCKET_EVENTS.FRIEND_ACCEPTED, ({ user }: { user: PublicUser }) =>
    store.getState()._friendAccepted(user)
  );
  socket.on(SOCKET_EVENTS.FRIEND_REMOVED, ({ friendId }: { friendId: string }) =>
    store.getState()._friendRemoved(friendId)
  );
  socket.on(
    SOCKET_EVENTS.FRIEND_REQUEST_UPDATE,
    ({ requestId, status }: { requestId: string; status: FriendRequestStatus | "cancelled" }) =>
      store.getState()._requestUpdate(requestId, status)
  );
  socket.on(SOCKET_EVENTS.FRIEND_BLOCKED, ({ userId }: { userId: string }) =>
    store.getState()._friendBlocked(userId)
  );
}
