import type { Message, PublicUser, UserStatus } from "@chatty/shared";

export interface ConversationDTO {
  id: string;
  type: "dm" | "group" | "server";
  participants: PublicUser[];
  lastMessage: {
    id: string;
    content: string;
    createdAt: string;
    senderUsername?: string;
  } | null;
  updatedAt: string;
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
