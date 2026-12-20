import type { Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { SOCKET_EVENTS, attachmentSchema } from "@chatty/shared";
import { canAccessConversation, serializeMessage } from "../controllers/conversationController.js";
import { emitToConversation } from "../sockets/index.js";
import { badRequest, forbidden, notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";

const sendSchema = z.object({
  content: z.string().max(4000).default(""),
  replyToId: z.string().optional(),
  messageType: z.enum(["text", "image", "system"]).default("text"),
  attachments: z.array(attachmentSchema).max(10).optional(),
}).refine((d) => d.content.trim().length > 0 || (d.attachments?.length ?? 0) > 0, {
  message: "Message must have text or an attachment",
});

async function loadAuthorized(req: AuthedRequest) {
  const conversationId = req.params.conversationId;
  if (!mongoose.isValidObjectId(conversationId)) throw notFound("Conversation not found");
  const convo = await Conversation.findById(conversationId);
  if (!convo) throw notFound("Conversation not found");
  if (!(await canAccessConversation(convo, req.userDoc!._id.toString()))) {
    throw forbidden("Not a participant of this conversation");
  }
  return convo;
}

export async function listMessages(req: AuthedRequest, res: Response) {
  const convo = await loadAuthorized(req);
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
  res.json({ messages: page.reverse().map(serializeMessage), hasMore });
}

export async function sendMessage(req: AuthedRequest, res: Response) {
  const convo = await loadAuthorized(req);
  const { content, replyToId, messageType, attachments } = sendSchema.parse(req.body);
  const userId = req.userDoc!._id;

  let replyTo: mongoose.Types.ObjectId | null = null;
  if (replyToId) {
    if (!mongoose.isValidObjectId(replyToId)) throw badRequest("Invalid replyToId");
    const target = await Message.findOne({ _id: replyToId, conversationId: convo._id });
    if (!target) throw notFound("Reply target not found");
    replyTo = target._id;
  }

  const message = await Message.create({
    conversationId: convo._id,
    senderId: userId,
    content,
    messageType,
    replyTo,
    attachments: attachments ?? [],
    readBy: [userId],
  });
  await Conversation.updateOne({ _id: convo._id }, { lastMessage: message._id });

  const populated = await Message.findById(message._id).populate({
    path: "senderId",
    select: "username avatar status",
  });
  const serialized = serializeMessage(populated!);
  void emitToConversation(convo._id.toString(), SOCKET_EVENTS.MESSAGE_NEW, serialized);
  res.status(201).json({ message: serialized });
}
