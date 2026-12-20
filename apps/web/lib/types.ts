import type { Message, PublicUser, UserStatus } from "@chatty/shared";

export interface ConversationDTO {
  id: string;
  type: "dm" | "group" | "server" | "channel";
  name?: string | null; // group name / channel name
  avatar?: string | null; // group avatar url (/uploads/...)
  ownerId?: string | null;
  admins?: string[];
  memberCount?: number;
  serverId?: string;
  participants: PublicUser[];
  lastMessage: {
    id: string;
    content: string;
    createdAt: string;
    senderUsername?: string;
  } | null;
  unreadCount?: number;
  updatedAt: string;
  createdAt?: string;
}

export interface PresenceInfo {
  status: UserStatus;
  lastSeen?: string;
}

export interface TypingUser {
  userId: string;
  username: string;
}

export interface SocketMessage extends Message {}
