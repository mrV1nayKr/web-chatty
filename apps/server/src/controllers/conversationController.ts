import type { Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { User } from "../models/User.js";
import { ServerMember } from "../models/ServerMember.js";
import { notFound, forbidden } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";

/** DM/group conversations require explicit participation; channel conversations require server membership. */
export async function canAccessConversation(
  convo: { type: string; participants: mongoose.Types.ObjectId[]; serverId?: mongoose.Types.ObjectId | null },
  userId: string
): Promise<boolean> {
  if (convo.type === "channel") {
    if (!convo.serverId) return false;
    return !!(await ServerMember.exists({ serverId: convo.serverId, userId }));
  }
  return convo.participants.some((p) => p.toString() === userId);
}

const openDmSchema = z.object({
  userId: z.string().min(1),
});

export async function listConversations(req: AuthedRequest, res: Response) {
  const userId = new mongoose.Types.ObjectId(req.userDoc!._id.toString());
  const convos = await Conversation.find({ participants: userId })
    .sort({ updatedAt: -1 })
    .limit(100)
    .populate({ path: "participants", select: "username avatar status lastSeen" })
    .populate({
      path: "lastMessage",
      populate: { path: "senderId", select: "username avatar" },
    });

  const result = await Promise.all(
    convos.map(async (c) => {
      const lastMsg = c.lastMessage as unknown as {
        _id: mongoose.Types.ObjectId;
        content: string;
        createdAt: Date;
        senderId?: { username: string };
      } | null;
      return {
        id: c._id.toString(),
        type: c.type,
        participants: (
          c.participants as unknown as {
            _id: mongoose.Types.ObjectId;
            username: string;
            avatar?: string | null;
            status: string;
            lastSeen?: Date;
          }[]
        ).map((p) => ({
          id: p._id.toString(),
          username: p.username,
          avatar: p.avatar ?? null,
          status: p.status,
          lastSeen: p.lastSeen?.toISOString(),
        })),
        lastMessage: lastMsg
          ? {
              id: lastMsg._id.toString(),
              content: lastMsg.content,
              createdAt: lastMsg.createdAt.toISOString(),
              senderUsername: lastMsg.senderId?.username,
            }
          : null,
        updatedAt: c.updatedAt.toISOString(),
      };
    })
  );
  res.json({ conversations: result });
}

export async function openDm(req: AuthedRequest, res: Response) {
  const { userId } = openDmSchema.parse(req.body);
  if (userId === req.userDoc!._id.toString()) throw forbidden("Cannot open a DM with yourself");

  const other = await User.findById(userId).select("username avatar status lastSeen");
  if (!other) throw notFound("User not found");

  const [a, b] = [req.userDoc!._id.toString(), userId].sort();
  const dmKey = `${a}_${b}`;

  let convo = await Conversation.findOne({ type: "dm", dmKey }).populate("participants");
  if (!convo) {
    convo = await Conversation.create({
      type: "dm",
      participants: [req.userDoc!._id.toString(), userId],
      dmKey,
    }).then((c) => c.populate("participants"));
  }

  const c = convo!;
  res.status(200).json({
    conversation: {
      id: c._id.toString(),
      type: c.type,
      participants: (c.participants as unknown as { _id: mongoose.Types.ObjectId; username: string; avatar?: string | null; status: string; lastSeen?: Date }[]).map((p) => ({
        id: p._id.toString(),
        username: p.username,
        avatar: p.avatar ?? null,
        status: p.status,
        lastSeen: p.lastSeen?.toISOString(),
      })),
    },
  });
}

export async function listMessages(req: AuthedRequest, res: Response) {
  const convoId = req.params.id;
  if (!mongoose.isValidObjectId(convoId)) throw notFound("Conversation not found");

  const convo = await Conversation.findById(convoId);
  if (!convo) throw notFound("Conversation not found");
  if (!(await canAccessConversation(convo, req.userDoc!._id.toString()))) {
    throw forbidden("Not a participant of this conversation");
  }

  const before = req.query.before as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 50, 100);

  const filter: Record<string, unknown> = { conversationId: convo._id };
  if (before && mongoose.isValidObjectId(before)) {
    const beforeMsg = await Message.findById(before).select("createdAt");
    if (beforeMsg) filter.createdAt = { $lt: beforeMsg.createdAt };
  }

  const messages = await Message.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit + 1)
    .populate({ path: "senderId", select: "username avatar status" });

  const hasMore = messages.length > limit;
  const page = hasMore ? messages.slice(0, limit) : messages;

  res.json({
    messages: page.reverse().map((m) => serializeMessage(m)),
    hasMore,
  });
}

export function serializeMessage(m: {
  _id: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  senderId: unknown;
  content: string;
  messageType: string;
  replyTo?: unknown;
  reactions: { emoji: string; userIds: { toString(): string }[] }[];
  isEdited: boolean;
  readBy: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}) {
  const sender = m.senderId as { _id?: mongoose.Types.ObjectId; username?: string; avatar?: string | null; status?: string } | undefined;
  return {
    id: m._id.toString(),
    conversationId: m.conversationId.toString(),
    senderId: String(sender?._id ?? m.senderId),
    sender: sender?.username
      ? { id: sender._id!.toString(), username: sender.username, avatar: sender.avatar ?? null, status: sender.status ?? "offline" }
      : undefined,
    content: m.content,
    messageType: m.messageType,
    replyTo: m.replyTo ? m.replyTo.toString() : null,
    reactions: m.reactions.map((r) => ({
      emoji: r.emoji,
      userIds: r.userIds.map((u) => u.toString()),
    })),
    isEdited: m.isEdited,
    readBy: m.readBy.map((u) => u.toString()),
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}
