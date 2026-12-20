import { z } from "zod";

/* ---------------------------------- Users --------------------------------- */

export const userStatusSchema = z.enum(["online", "idle", "dnd", "offline"]);
export type UserStatus = z.infer<typeof userStatusSchema>;

export interface PublicUser {
  id: string;
  username: string;
  email?: string;
  avatar?: string | null;
  status: UserStatus;
  lastSeen?: string;
}

export interface AuthUser extends PublicUser {
  email: string;
}

/* ------------------------------ Conversations ------------------------------ */

export type ConversationType = "dm" | "group" | "server"; // 'server' reserved for future channels

export interface ConversationParticipant {
  user: PublicUser;
  lastReadAt?: string;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  participants: PublicUser[];
  lastMessage?: Message | null;
  createdAt: string;
  updatedAt: string;
}

/* --------------------------------- Messages -------------------------------- */

export const messageTypeSchema = z.enum(["text", "image", "system"]);
export type MessageType = z.infer<typeof messageTypeSchema>;

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender?: PublicUser;
  content: string;
  messageType: MessageType;
  replyTo?: string | null; // id of the replied-to message
  reactions: Reaction[];
  isEdited: boolean;
  readBy: string[];
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Socket events ------------------------------ */

export const SOCKET_EVENTS = {
  // client -> server
  MESSAGE_SEND: "message:send",
  MESSAGE_EDIT: "message:edit",
  MESSAGE_DELETE: "message:delete",
  TYPING_START: "typing:start",
  TYPING_STOP: "typing:stop",
  MESSAGE_REACT: "message:react",
  MESSAGE_READ: "message:read",
  CONVERSATION_OPEN: "conversation:open",
  // server -> client
  MESSAGE_NEW: "message:new",
  MESSAGE_UPDATED: "message:updated",
  MESSAGE_DELETED: "message:deleted",
  TYPING_UPDATE: "typing:update",
  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
  MESSAGE_REACTION: "message:reaction",
  MESSAGE_READ_UPDATE: "message:read:update",
  ERROR: "error",
} as const;

/* ------------------------------ Socket payloads ---------------------------- */

export const sendMessageSchema = z.object({
  conversationId: z.string().min(1),
  content: z.string().min(1).max(4000),
  replyToId: z.string().optional(),
  messageType: messageTypeSchema.default("text"),
});
export type SendMessagePayload = z.infer<typeof sendMessageSchema>;

export const editMessageSchema = z.object({
  messageId: z.string().min(1),
  content: z.string().min(1).max(4000),
});
export type EditMessagePayload = z.infer<typeof editMessageSchema>;

export const deleteMessageSchema = z.object({
  messageId: z.string().min(1),
});
export type DeleteMessagePayload = z.infer<typeof deleteMessageSchema>;

export const reactSchema = z.object({
  messageId: z.string().min(1),
  emoji: z.string().min(1).max(16),
});
export type ReactPayload = z.infer<typeof reactSchema>;

export const typingSchema = z.object({
  conversationId: z.string().min(1),
});
export type TypingPayload = z.infer<typeof typingSchema>;

export const openConversationSchema = z.object({
  conversationId: z.string().min(1),
});
export type OpenConversationPayload = z.infer<typeof openConversationSchema>;

export const searchUsersSchema = z.object({
  q: z.string().min(1).max(64),
});
export type SearchUsersQuery = z.infer<typeof searchUsersSchema>;

export const readSchema = z.object({
  conversationId: z.string().min(1),
  messageId: z.string().min(1).optional(),
});
export type ReadPayload = z.infer<typeof readSchema>;

export const ackSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
});
export type Ack = z.infer<typeof ackSchema>;
