"use client";

import { create } from "zustand";
import type { Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  type Ack,
  type Message,
  type PublicUser,
  type UserStatus,
} from "@chatty/shared";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/store/auth";
import type { ConversationDTO, PresenceInfo, TypingUser } from "@/lib/types";

interface ChatState {
  conversations: ConversationDTO[];
  activeConversationId: string | null;
  messages: Record<string, Message[]>;
  hasMore: Record<string, boolean>;
  loadingMessages: Record<string, boolean>;
  typing: Record<string, TypingUser[]>;
  presence: Record<string, PresenceInfo>;
  socketConnected: boolean;
  replyTo: Message | null;
  setReplyTo: (m: Message | null) => void;

  loadConversations: () => Promise<void>;
  selectConversation: (id: string | null) => Promise<void>;
  loadOlderMessages: (conversationId: string) => Promise<void>;
  sendMessage: (content: string, replyToId?: string) => Promise<void>;
  editMessage: (messageId: string, content: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => Promise<void>;
  emitTyping: (isTyping: boolean) => void;
  openDmWith: (userId: string) => Promise<ConversationDTO>;
  registerConversation: (convo: ConversationDTO) => void;
  searchUsers: (q: string) => Promise<PublicUser[]>;

  // internal, used by socket bindings
  _setSocketConnected: (v: boolean) => void;
  _appendMessage: (m: Message) => void;
  _updateMessage: (m: Message) => void;
  _removeMessage: (messageId: string, conversationId: string) => void;
  _applyReactions: (messageId: string, conversationId: string, reactions: Message["reactions"]) => void;
  _setTyping: (conversationId: string, user: TypingUser, isTyping: boolean) => void;
  _setPresence: (userId: string, info: PresenceInfo) => void;
  _markConversationRead: (conversationId: string, userId: string, upToMessageId?: string | null) => void;
}

const emitWithAck = <T extends object>(
  socket: Socket,
  event: string,
  payload: object
): Promise<T> =>
  new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (err: Error | null, res: T & Ack) => {
      if (err || !res?.ok) resolve({} as T);
      else resolve(res);
    });
  });

let typingThrottle = 0;
let typingStopTimer: ReturnType<typeof setTimeout> | null = null;

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messages: {},
  hasMore: {},
  loadingMessages: {},
  typing: {},
  presence: {},
  socketConnected: false,
  replyTo: null,
  setReplyTo: (m) => set({ replyTo: m }),

  loadConversations: async () => {
    const { data } = await api.get<{ conversations: ConversationDTO[] }>("/conversations");
    set({ conversations: data.conversations });
  },

  selectConversation: async (id) => {
    set({ activeConversationId: id, replyTo: null });
    if (!id) return;
    const socket = getSocket();
    if (socket.connected) {
      socket.emit(SOCKET_EVENTS.CONVERSATION_OPEN, { conversationId: id }, (res: Ack & { online?: Record<string, PresenceInfo> }) => {
        if (res?.ok && res.online) {
          for (const [uid, info] of Object.entries(res.online)) {
            get()._setPresence(uid, info);
          }
        }
      });
    }
    const state = get();
    if (!state.messages[id]) {
      set((s) => ({ loadingMessages: { ...s.loadingMessages, [id]: true } }));
      try {
        const { data } = await api.get<{ messages: Message[]; hasMore: boolean }>(
          `/conversations/${id}/messages`
        );
        set((s) => ({
          messages: { ...s.messages, [id]: data.messages },
          hasMore: { ...s.hasMore, [id]: data.hasMore },
        }));
      } finally {
        set((s) => ({ loadingMessages: { ...s.loadingMessages, [id]: false } }));
      }
      // mark read
      const me = useAuthStore.getState().user;
      if (me) get()._markConversationRead(id, me.id);
      socket.emit(SOCKET_EVENTS.MESSAGE_READ, { conversationId: id });
    }
  },

  loadOlderMessages: async (conversationId) => {
    const msgs = get().messages[conversationId];
    if (!msgs?.length || !get().hasMore[conversationId]) return;
    const { data } = await api.get<{ messages: Message[]; hasMore: boolean }>(
      `/conversations/${conversationId}/messages`,
      { params: { before: msgs[0].id, limit: 50 } }
    );
    set((s) => ({
      messages: { ...s.messages, [conversationId]: [...data.messages, ...msgs] },
      hasMore: { ...s.hasMore, [conversationId]: data.hasMore },
    }));
  },

  sendMessage: async (content, replyToId) => {
    const id = get().activeConversationId;
    if (!id || !content.trim()) return;
    const socket = getSocket();
    const res = await emitWithAck<{ message: Message }>(socket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: id,
      content: content.trim(),
      replyToId,
      messageType: "text",
    });
    if (res.message && !get().messages[id]?.some((m) => m.id === res.message.id)) {
      get()._appendMessage(res.message);
    }
    get().emitTyping(false);
  },

  editMessage: async (messageId, content) => {
    const socket = getSocket();
    await emitWithAck(socket, SOCKET_EVENTS.MESSAGE_EDIT, { messageId, content });
  },

  deleteMessage: async (messageId) => {
    const socket = getSocket();
    // find which conversation this message belongs to
    const convId = Object.keys(get().messages).find((cid) =>
      get().messages[cid]?.some((m) => m.id === messageId)
    );
    await emitWithAck(socket, SOCKET_EVENTS.MESSAGE_DELETE, { messageId });
    if (convId) get()._removeMessage(messageId, convId);
  },

  toggleReaction: async (messageId, emoji) => {
    const socket = getSocket();
    await emitWithAck(socket, SOCKET_EVENTS.MESSAGE_REACT, { messageId, emoji });
  },

  emitTyping: (isTyping) => {
    const id = get().activeConversationId;
    if (!id) return;
    const now = Date.now();
    if (isTyping) {
      if (now - typingThrottle < 2500) return;
      typingThrottle = now;
      getSocket().emit(SOCKET_EVENTS.TYPING_START, { conversationId: id });
      if (typingStopTimer) clearTimeout(typingStopTimer);
      typingStopTimer = setTimeout(() => get().emitTyping(false), 4000);
    } else {
      typingThrottle = 0;
      if (typingStopTimer) {
        clearTimeout(typingStopTimer);
        typingStopTimer = null;
      }
      getSocket().emit(SOCKET_EVENTS.TYPING_STOP, { conversationId: id });
    }
  },

  openDmWith: async (userId) => {
    const { data } = await api.post<{ conversation: ConversationDTO }>("/conversations/dm", {
      userId,
    });
    const convo = data.conversation;
    set((s) => {
      const exists = s.conversations.some((c) => c.id === convo.id);
      return {
        conversations: exists
          ? s.conversations
          : [convo, ...s.conversations],
      };
    });
    await get().selectConversation(convo.id);
    return convo;
  },

  registerConversation: (convo) =>
    set((s) => ({
      conversations: s.conversations.some((c) => c.id === convo.id)
        ? s.conversations
        : [...s.conversations, convo],
    })),

  searchUsers: async (q) => {
    const { data } = await api.get<{ users: PublicUser[] }>("/users/search", { params: { q } });
    return data.users;
  },

  _setSocketConnected: (v) => set({ socketConnected: v }),

  _appendMessage: (m) =>
    set((s) => {
      const list = s.messages[m.conversationId] ?? [];
      if (list.some((x) => x.id === m.id)) return s;
      const conversations = s.conversations.map((c) =>
        c.id === m.conversationId
          ? {
              ...c,
              lastMessage: {
                id: m.id,
                content: m.content,
                createdAt: m.createdAt,
                senderUsername: m.sender?.username,
              },
              updatedAt: m.createdAt,
            }
          : c
      );
      return {
        messages: { ...s.messages, [m.conversationId]: [...list, m] },
        conversations,
      };
    }),

  _updateMessage: (m) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [m.conversationId]: (s.messages[m.conversationId] ?? []).map((x) =>
          x.id === m.id ? m : x
        ),
      },
    })),

  _removeMessage: (messageId, conversationId) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: (s.messages[conversationId] ?? []).filter((x) => x.id !== messageId),
      },
    })),

  _applyReactions: (messageId, conversationId, reactions) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: (s.messages[conversationId] ?? []).map((x) =>
          x.id === messageId ? { ...x, reactions } : x
        ),
      },
    })),

  _setTyping: (conversationId, user, isTyping) =>
    set((s) => {
      const current = s.typing[conversationId] ?? [];
      const next = isTyping
        ? current.some((u) => u.userId === user.userId)
          ? current
          : [...current, user]
        : current.filter((u) => u.userId !== user.userId);
      return { typing: { ...s.typing, [conversationId]: next } };
    }),

  _setPresence: (userId, info) =>
    set((s) => ({
      presence: { ...s.presence, [userId]: info },
      conversations: s.conversations.map((c) => ({
        ...c,
        participants: c.participants.map((p) =>
          p.id === userId ? { ...p, status: info.status as UserStatus, lastSeen: info.lastSeen } : p
        ),
      })),
    })),

  _markConversationRead: (conversationId, userId, upToMessageId) =>
    set((s) => {
      const list = s.messages[conversationId] ?? [];
      const upTo = upToMessageId ? list.find((m) => m.id === upToMessageId)?.createdAt : undefined;
      return {
        messages: {
          ...s.messages,
          [conversationId]: list.map((m) =>
            m.readBy.includes(userId) || (upTo && m.createdAt > upTo) ? m : { ...m, readBy: [...m.readBy, userId] }
          ),
        },
      };
    }),
}));

/* --------------------------- Socket event binding --------------------------- */

export function bindChatSocketEvents(socket: Socket) {
  const store = useChatStore;

  socket.on("connect", () => store.getState()._setSocketConnected(true));
  socket.on("disconnect", () => store.getState()._setSocketConnected(false));

  socket.on(SOCKET_EVENTS.MESSAGE_NEW, (m: Message) => store.getState()._appendMessage(m));
  socket.on(SOCKET_EVENTS.MESSAGE_UPDATED, (m: Message) => store.getState()._updateMessage(m));
  socket.on(SOCKET_EVENTS.MESSAGE_DELETED, ({ messageId, conversationId }: { messageId: string; conversationId: string }) =>
    store.getState()._removeMessage(messageId, conversationId)
  );
  socket.on(SOCKET_EVENTS.MESSAGE_REACTION, ({ messageId, conversationId, reactions }: { messageId: string; conversationId: string; reactions: Message["reactions"] }) =>
    store.getState()._applyReactions(messageId, conversationId, reactions)
  );
  socket.on(
    SOCKET_EVENTS.TYPING_UPDATE,
    ({ conversationId, userId, username, isTyping }: { conversationId: string; userId: string; username: string; isTyping: boolean }) =>
      store.getState()._setTyping(conversationId, { userId, username }, isTyping)
  );
  socket.on(
    SOCKET_EVENTS.USER_ONLINE,
    ({ userId, lastSeen }: { userId: string; status: string; lastSeen?: string }) =>
      store.getState()._setPresence(userId, { status: "online", lastSeen })
  );
  socket.on(
    SOCKET_EVENTS.USER_OFFLINE,
    ({ userId, lastSeen }: { userId: string; status: string; lastSeen?: string }) =>
      store.getState()._setPresence(userId, { status: "offline", lastSeen })
  );
  socket.on(
    SOCKET_EVENTS.MESSAGE_READ_UPDATE,
    ({ conversationId, userId, messageId }: { conversationId: string; userId: string; messageId?: string | null }) => {
      store.getState()._markConversationRead(conversationId, userId, messageId);
    }
  );
}
