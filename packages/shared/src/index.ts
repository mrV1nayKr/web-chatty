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

export type ConversationType = "dm" | "group" | "server" | "channel"; // 'channel' = server text channel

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

export interface Attachment {
  url: string; // server-relative path, e.g. /uploads/<file>
  name: string;
  mimeType: string;
  size: number;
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
  attachments: Attachment[];
  isEdited: boolean;
  readBy: string[];
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------------- Friends -------------------------------- */

export type FriendRelation =
  | "self"
  | "friend"
  | "pending_outgoing"
  | "pending_incoming"
  | "blocked"
  | "blocked_by"
  | "none";

export type FriendRequestStatus = "pending" | "accepted" | "rejected";

export interface FriendRequestDTO {
  id: string;
  requester: PublicUser;
  addressee: PublicUser;
  status: FriendRequestStatus;
  createdAt: string;
}

export interface FriendDTO {
  id: string; // friendship id
  user: PublicUser; // the other user
  createdAt: string;
}

export interface BlockedUserDTO {
  id: string; // block id
  user: PublicUser;
  createdAt: string;
}

export interface UserSearchResult extends PublicUser {
  relation: FriendRelation;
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
  // voice calls (signaling over socket, media over WebRTC)
  CALL_INVITE: "call:invite",
  CALL_ACCEPT: "call:accept",
  CALL_REJECT: "call:reject",
  CALL_END: "call:end",
  CALL_SIGNAL: "call:signal",
  // server -> client
  CALL_INCOMING: "call:incoming",
  CALL_ACCEPTED: "call:accepted",
  CALL_REJECTED: "call:rejected",
  CALL_BUSY: "call:busy",
  CALL_ENDED: "call:ended",
  FRIEND_REQUEST: "friend:request",
  FRIEND_ACCEPTED: "friend:accepted",
  FRIEND_REMOVED: "friend:removed",
  FRIEND_REQUEST_UPDATE: "friend:request:update",
  FRIEND_BLOCKED: "friend:blocked",
  MESSAGE_NEW: "message:new",
  MESSAGE_UPDATED: "message:updated",
  MESSAGE_DELETED: "message:deleted",
  TYPING_UPDATE: "typing:update",
  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
  MESSAGE_REACTION: "message:reaction",
  MESSAGE_READ_UPDATE: "message:read:update",
  // group conversations — pushed to members after membership/metadata changes
  CONVERSATION_UPDATED: "conversation:updated",
  GROUP_MEMBER_ADDED: "group:member:added",
  GROUP_MEMBER_REMOVED: "group:member:removed",
  GROUP_MEMBER_LEFT: "group:member:left",
  ERROR: "error",
} as const;

/* ------------------------------ Socket payloads ---------------------------- */

export const attachmentSchema = z.object({
  url: z.string().min(1).max(512).regex(/^\/uploads\/[\w.-]+$/, "Invalid attachment url"),
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(128),
  size: z.number().int().nonnegative().max(50 * 1024 * 1024),
});
export type AttachmentInput = z.infer<typeof attachmentSchema>;

export const sendMessageSchema = z.object({
  conversationId: z.string().min(1),
  content: z.string().max(4000).default(""),
  replyToId: z.string().optional(),
  messageType: messageTypeSchema.default("text"),
  attachments: z.array(attachmentSchema).max(10).optional(),
}).refine((d) => d.content.trim().length > 0 || (d.attachments?.length ?? 0) > 0, {
  message: "Message must have text or an attachment",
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

/* ---------------------------------- Servers -------------------------------- */

export type ChannelKind = "text" | "voice";

export interface ChannelDTO {
  id: string;
  serverId: string;
  name: string;
  type: ChannelKind;
  topic?: string | null;
  position: number;
  conversationId?: string | null;
}

export interface ServerMemberDTO {
  user: PublicUser;
  nickname?: string | null;
  roles: string[];
  joinedAt: string;
}

export interface ServerDTO {
  id: string;
  name: string;
  icon?: string | null;
  ownerId: string;
  isOwner: boolean;
  channels: ChannelDTO[];
  members?: ServerMemberDTO[];
  memberCount?: number;
  createdAt: string;
}

export const createServerSchema = z.object({
  name: z.string().min(2).max(64),
});
export type CreateServerInput = z.infer<typeof createServerSchema>;

export const createChannelSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/, "Channel names may only contain lowercase letters, numbers, _ and -"),
  type: z.enum(["text", "voice"]).default("text"),
  topic: z.string().max(256).optional(),
});
export type CreateChannelInput = z.infer<typeof createChannelSchema>;

export const joinServerSchema = z.object({
  serverId: z.string().min(1),
});
