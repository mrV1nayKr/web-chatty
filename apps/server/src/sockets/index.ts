import { Server } from "socket.io";
import type { Socket } from "socket.io";
import type { Server as HttpServer } from "http";
import { env } from "../config/env.js";
import mongoose from "mongoose";
import {
  SOCKET_EVENTS,
  sendMessageSchema,
  editMessageSchema,
  deleteMessageSchema,
  reactSchema,
  typingSchema,
  openConversationSchema,
  readSchema,
  type Ack,
  type Message,
} from "@chatty/shared";
import { verifySupabaseToken, type SupabaseAuthPayload } from "../utils/supabaseAuth.js";
import { getOrCreateUser } from "../services/userService.js";
import { Conversation } from "../models/Conversation.js";
import { Message as MessageModel } from "../models/Message.js";
import { User } from "../models/User.js";
import { ServerMember } from "../models/ServerMember.js";
import { canAccessConversation, serializeMessage } from "../controllers/conversationController.js";

/* ------------------------------- Presence ---------------------------------- */

const userSockets = new Map<string, Set<string>>();
const typingTimers = new Map<string, NodeJS.Timeout>();

function addSocket(userId: string, socketId: string) {
  const set = userSockets.get(userId) ?? new Set<string>();
  set.add(socketId);
  userSockets.set(userId, set);
}

function removeSocket(userId: string, socketId: string): boolean {
  const set = userSockets.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    userSockets.delete(userId);
    return true; // user fully offline
  }
  return false;
}

export function isUserOnline(userId: string): boolean {
  return (userSockets.get(userId)?.size ?? 0) > 0;
}

async function conversationPartnerIds(userId: string): Promise<string[]> {
  const uid = new mongoose.Types.ObjectId(userId);
  const myServers = await ServerMember.find({ userId: uid }).select("serverId");
  const serverIds = myServers.map((m) => m.serverId);

  const convos = await Conversation.find({
    $or: [
      { participants: uid },
      { type: "channel", serverId: { $in: serverIds } },
    ],
  }).select("participants serverId type");

  const partners = new Set<string>();
  for (const c of convos) {
    if (c.type === "channel" && c.serverId) {
      const members = await ServerMember.find({ serverId: c.serverId }).select("userId");
      for (const m of members) {
        const pid = m.userId.toString();
        if (pid !== userId) partners.add(pid);
      }
    } else {
      for (const p of c.participants) {
        const pid = p.toString();
        if (pid !== userId) partners.add(pid);
      }
    }
  }
  return [...partners];
}

async function emitPresence(userId: string, online: boolean) {
  const partners = await conversationPartnerIds(userId);
  const payload = {
    userId,
    status: online ? "online" : "offline",
    lastSeen: online ? undefined : new Date().toISOString(),
  };
  const event = online ? SOCKET_EVENTS.USER_ONLINE : SOCKET_EVENTS.USER_OFFLINE;
  for (const pid of partners) {
    io?.to(`user:${pid}`).emit(event, payload);
  }
}

let io: Server | null = null;

/* --------------------------------- Helpers --------------------------------- */

function fail(ack: ((r: Ack) => void) | undefined, error: string) {
  ack?.({ ok: false, error });
}

async function isParticipant(conversationId: string, userId: string) {
  if (!mongoose.isValidObjectId(conversationId)) return null;
  const convo = await Conversation.findById(conversationId);
  if (!convo) return null;
  return (await canAccessConversation(convo, userId)) ? convo : null;
}

/** Emit an event to every recipient's personal room (works even if they haven't opened the conv view). */
async function emitToConversation(
  conversationId: string,
  event: string,
  payload: unknown
) {
  const convo = await Conversation.findById(conversationId).select("type participants serverId");
  if (!convo || !io) return;
  let recipientIds: string[];
  if (convo.type === "channel" && convo.serverId) {
    const members = await ServerMember.find({ serverId: convo.serverId }).select("userId");
    recipientIds = members.map((m) => m.userId.toString());
  } else {
    recipientIds = convo.participants.map((p) => p.toString());
  }
  for (const pid of recipientIds) {
    io.to(`user:${pid}`).emit(event, payload);
  }
}

function serialize(m: unknown): Message {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return serializeMessage(m as any) as unknown as Message;
}

/** Wrap async socket handlers so rejections ack an error instead of crashing the process. */
function guard(
  fn: (socket: Socket, payload: unknown, ack?: (r: Ack) => void) => Promise<void>
) {
  return (socket: Socket) => (payload: unknown, ack?: (r: Ack) => void) => {
    fn(socket, payload, ack).catch((err) => {
      console.error("Socket handler error:", err);
      fail(ack, "Internal error");
    });
  };
}

/* --------------------------------- Handlers -------------------------------- */

async function onMessageSend(
  socket: Socket,
  payload: unknown,
  ack?: (r: Ack & { message?: Message }) => void
) {
  const parsed = sendMessageSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { conversationId, content, replyToId, messageType } = parsed.data;
  const userId = socket.data.user.id as string;

  const convo = await isParticipant(conversationId, userId);
  if (!convo) return fail(ack, "Conversation not found");

  let replyTo: mongoose.Types.ObjectId | null = null;
  if (replyToId) {
    if (!mongoose.isValidObjectId(replyToId)) return fail(ack, "Invalid replyToId");
    const target = await MessageModel.findOne({ _id: replyToId, conversationId: convo._id });
    if (!target) return fail(ack, "Reply target not found");
    replyTo = target._id;
  }

  const message = await MessageModel.create({
    conversationId: convo._id,
    senderId: new mongoose.Types.ObjectId(userId),
    content,
    messageType,
    replyTo,
    readBy: [new mongoose.Types.ObjectId(userId)],
  });

  await Conversation.updateOne({ _id: convo._id }, { lastMessage: message._id });

  const populated = await MessageModel.findById(message._id).populate({
    path: "senderId",
    select: "username avatar status",
  });
  const serialized = serialize(populated);

  void emitToConversation(convo._id.toString(), SOCKET_EVENTS.MESSAGE_NEW, serialized);
  ack?.({ ok: true, message: serialized });
}

async function onMessageEdit(
  socket: Socket,
  payload: unknown,
  ack?: (r: Ack & { message?: Message }) => void
) {
  const parsed = editMessageSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { messageId, content } = parsed.data;
  const userId = socket.data.user.id as string;

  const message = await MessageModel.findById(messageId);
  if (!message) return fail(ack, "Message not found");
  if (message.senderId.toString() !== userId) return fail(ack, "Not allowed");

  message.content = content;
  message.isEdited = true;
  await message.save();

  const populated = await MessageModel.findById(messageId).populate({
    path: "senderId",
    select: "username avatar status",
  });
  const serialized = serialize(populated);
  void emitToConversation(message.conversationId.toString(), SOCKET_EVENTS.MESSAGE_UPDATED, serialized);
  ack?.({ ok: true, message: serialized });
}

async function onMessageDelete(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = deleteMessageSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { messageId } = parsed.data;
  const userId = socket.data.user.id as string;

  const message = await MessageModel.findById(messageId);
  if (!message) return fail(ack, "Message not found");
  if (message.senderId.toString() !== userId) return fail(ack, "Not allowed");

  const convId = message.conversationId.toString();
  await MessageModel.deleteOne({ _id: message._id });
  await Conversation.updateOne(
    { _id: message.conversationId, lastMessage: message._id },
    { $set: { lastMessage: null } }
  );

  void emitToConversation(convId, SOCKET_EVENTS.MESSAGE_DELETED, {
    messageId: messageId,
    conversationId: convId,
  });
  ack?.({ ok: true });
}

async function onTyping(socket: Socket, payload: unknown, isTyping: boolean, ack?: (r: Ack) => void) {
  const parsed = typingSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { conversationId } = parsed.data;
  const userId = socket.data.user.id as string;

  const convo = await isParticipant(conversationId, userId);
  if (!convo) return fail(ack, "Conversation not found");

  const key = `${socket.id}:${conversationId}`;
  const existing = typingTimers.get(key);
  if (existing) clearTimeout(existing);

  socket.to(`conv:${convo._id.toString()}`).emit(SOCKET_EVENTS.TYPING_UPDATE, {
    conversationId: convo._id.toString(),
    userId,
    username: socket.data.user.username,
    isTyping,
  });

  if (isTyping) {
    typingTimers.set(
      key,
      setTimeout(() => {
        socket.to(`conv:${convo._id.toString()}`).emit(SOCKET_EVENTS.TYPING_UPDATE, {
          conversationId: convo._id.toString(),
          userId,
          username: socket.data.user.username,
          isTyping: false,
        });
        typingTimers.delete(key);
      }, 6000)
    );
  }
  ack?.({ ok: true });
}

async function onReact(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = reactSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { messageId, emoji } = parsed.data;
  const userId = socket.data.user.id as string;

  const message = await MessageModel.findById(messageId);
  if (!message) return fail(ack, "Message not found");

  const convo = await isParticipant(message.conversationId.toString(), userId);
  if (!convo) return fail(ack, "Not allowed");

  // toggle: remove if present, else add
  const reaction = message.reactions.find((r) => r.emoji === emoji);
  const uid = new mongoose.Types.ObjectId(userId);
  if (reaction) {
    const idx = reaction.userIds.findIndex((u) => u.toString() === userId);
    if (idx >= 0) {
      reaction.userIds.splice(idx, 1);
      if (reaction.userIds.length === 0) {
        message.reactions = message.reactions.filter((r) => r.emoji !== emoji);
      }
    } else {
      reaction.userIds.push(uid);
    }
  } else {
    message.reactions.push({ emoji, userIds: [uid] });
  }
  message.markModified("reactions");
  await message.save();

  const convId = message.conversationId.toString();
  void emitToConversation(convId, SOCKET_EVENTS.MESSAGE_REACTION, {
    messageId: messageId,
    conversationId: convId,
    reactions: message.reactions.map((r) => ({
      emoji: r.emoji,
      userIds: r.userIds.map((u) => u.toString()),
    })),
  });
  ack?.({ ok: true });
}

async function onRead(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = readSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { conversationId, messageId } = parsed.data;
  const userId = socket.data.user.id as string;

  const convo = await isParticipant(conversationId, userId);
  if (!convo) return fail(ack, "Conversation not found");

  const filter: Record<string, unknown> = { conversationId: convo._id };
  if (messageId && mongoose.isValidObjectId(messageId)) {
    const target = await MessageModel.findById(messageId).select("createdAt");
    if (target) filter.createdAt = { $lte: target.createdAt };
  }

  await MessageModel.updateMany(filter, {
    $addToSet: { readBy: new mongoose.Types.ObjectId(userId) },
  });

  socket.to(`conv:${convo._id.toString()}`).emit(SOCKET_EVENTS.MESSAGE_READ_UPDATE, {
    conversationId: convo._id.toString(),
    userId,
    messageId: messageId ?? null,
  });
  ack?.({ ok: true });
}

async function onConversationOpen(socket: Socket, payload: unknown, ack?: (r: Ack & { online?: Record<string, { status: string; lastSeen?: string }> }) => void) {
  const parsed = openConversationSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { conversationId } = parsed.data;
  const userId = socket.data.user.id as string;

  const convo = await isParticipant(conversationId, userId);
  if (!convo) return fail(ack, "Conversation not found");

  socket.join(`conv:${convo._id.toString()}`);

  // presence snapshot for other conversation members
  let others: mongoose.Types.ObjectId[];
  if (convo.type === "channel" && convo.serverId) {
    const members = await ServerMember.find({ serverId: convo.serverId }).select("userId");
    others = members.map((m) => m.userId).filter((id) => id.toString() !== userId);
  } else {
    others = convo.participants.filter((p) => p.toString() !== userId);
  }
  const docs = await User.find({ _id: { $in: others } }).select("username status lastSeen");
  const online: Record<string, { status: string; lastSeen?: string }> = {};
  for (const p of docs) {
    const pid = p._id.toString();
    online[pid] = {
      status: isUserOnline(pid) ? "online" : (p.status ?? "offline"),
      lastSeen: p.lastSeen?.toISOString(),
    };
  }
  ack?.({ ok: true, online });
}

/* --------------------------------- Setup ----------------------------------- */

export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error("unauthorized"));
    verifySupabaseToken(token)
      .then((payload) => {
        socket.data.supabaseUser = payload;
        next();
      })
      .catch(() => next(new Error("unauthorized")));
  });

  io!.on("connection", (socket: Socket) => {
    void handleConnection(socket).catch((err) => {
      console.error("Socket connection error:", err);
      socket.disconnect(true);
    });
  });

  async function handleConnection(socket: Socket) {
    const supabaseUser = socket.data.supabaseUser as SupabaseAuthPayload;
    const userDoc = await getOrCreateUser(supabaseUser);
    const userId = userDoc._id.toString();
    socket.data.user = { id: userId, username: userDoc.username };
    addSocket(userId, socket.id);
    socket.join(`user:${userId}`);

    // mark online on first socket
    const wasOffline = !isUserOnline(userId) || userSockets.get(userId)!.size === 1;
    if (wasOffline) {
      await User.updateOne({ _id: userId }, { status: "online" });
      emitPresence(userId, true);
      // send online status of conversation partners to this user
      const partners = await conversationPartnerIds(userId);
      const partnerDocs = await User.find({ _id: { $in: partners } }).select("username status lastSeen");
      for (const p of partnerDocs) {
        socket.emit(SOCKET_EVENTS.USER_ONLINE, {
          userId: p._id.toString(),
          status: isUserOnline(p._id.toString()) ? "online" : "offline",
          lastSeen: p.lastSeen?.toISOString(),
        });
      }
    }

    socket.on(SOCKET_EVENTS.MESSAGE_SEND, guard(onMessageSend)(socket));
    socket.on(SOCKET_EVENTS.MESSAGE_EDIT, guard(onMessageEdit)(socket));
    socket.on(SOCKET_EVENTS.MESSAGE_DELETE, guard(onMessageDelete)(socket));
    socket.on(SOCKET_EVENTS.TYPING_START, (p, ack) => guard((s, pl, a) => onTyping(s, pl, true, a))(socket)(p, ack));
    socket.on(SOCKET_EVENTS.TYPING_STOP, (p, ack) => guard((s, pl, a) => onTyping(s, pl, false, a))(socket)(p, ack));
    socket.on(SOCKET_EVENTS.MESSAGE_REACT, guard(onReact)(socket));
    socket.on(SOCKET_EVENTS.MESSAGE_READ, guard(onRead)(socket));
    socket.on(SOCKET_EVENTS.CONVERSATION_OPEN, guard(onConversationOpen)(socket));

    socket.on("disconnect", () => {
      void handleDisconnect(socket).catch((err) => console.error("Disconnect error:", err));
    });
  }

  async function handleDisconnect(socket: Socket) {
    const userId = socket.data.user.id as string;
    for (const [key] of typingTimers) {
      if (key.startsWith(`${socket.id}:`)) {
        clearTimeout(typingTimers.get(key)!);
        typingTimers.delete(key);
      }
    }
    const fullyOffline = removeSocket(userId, socket.id);
    if (fullyOffline) {
      await User.updateOne({ _id: userId }, { status: "offline", lastSeen: new Date() });
      void emitPresence(userId, false);
    }
  }

  return io;
}
