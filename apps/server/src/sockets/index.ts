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
import { Friendship } from "../models/Friendship.js";
import { Block } from "../models/Block.js";
import { canAccessConversation, serializeMessage } from "../controllers/conversationController.js";
import { areFriends } from "../services/friendService.js";
import { z } from "zod";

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

  const friendships = await Friendship.find({
    $or: [{ userA: uid }, { userB: uid }],
  }).select("userA userB");

  const convos = await Conversation.find({
    $or: [
      { participants: uid },
      { type: "channel", serverId: { $in: serverIds } },
    ],
  }).select("participants serverId type");

  const partners = new Set<string>();
  for (const f of friendships) {
    const fid = f.userA.toString() === userId ? f.userB.toString() : f.userA.toString();
    partners.add(fid);
  }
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

/* ---------------------------------- Calls ---------------------------------- */

interface CallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  status: "ringing" | "active";
}

const calls = new Map<string, CallRecord>();
const userCall = new Map<string, string>(); // userId -> callId (ringing or active)

const callIdSchema = z.string().min(8).max(64);
const callInviteSchema = z.object({ callId: callIdSchema, userId: z.string().min(1) });
const callSignalSchema = z.object({
  callId: callIdSchema,
  type: z.enum(["offer", "answer", "ice", "busy", "end"]),
  payload: z.unknown(),
});

function callPeer(call: CallRecord, userId: string): string | null {
  if (call.callerId === userId) return call.calleeId;
  if (call.calleeId === userId) return call.callerId;
  return null;
}

function deleteCall(callId: string) {
  const call = calls.get(callId);
  if (!call) return null;
  calls.delete(callId);
  userCall.delete(call.callerId);
  userCall.delete(call.calleeId);
  return call;
}

function endCallFor(callId: string, reason: string, exceptUserId?: string) {
  const call = deleteCall(callId);
  if (!call || !io) return;
  for (const uid of [call.callerId, call.calleeId]) {
    if (uid !== exceptUserId) {
      io.to(`user:${uid}`).emit(SOCKET_EVENTS.CALL_ENDED, { callId, reason });
    }
  }
}

async function onCallInvite(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = callInviteSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { callId, userId: calleeId } = parsed.data;
  const callerId = socket.data.user.id as string;

  if (callerId === calleeId) return fail(ack, "Cannot call yourself");
  if (!mongoose.isValidObjectId(calleeId)) return fail(ack, "User not found");
  if (calls.has(callId) || userCall.has(callerId)) return fail(ack, "You are already in a call");
  if (userCall.has(calleeId)) {
    emitToUser(callerId, SOCKET_EVENTS.CALL_BUSY, { callId });
    return fail(ack, "User is busy");
  }
  const callee = await User.findById(calleeId).select("username");
  if (!callee) return fail(ack, "User not found");
  if (!(await areFriends(callerId, calleeId))) return fail(ack, "You can only call friends");

  calls.set(callId, { id: callId, callerId, calleeId, status: "ringing" });
  userCall.set(callerId, callId);
  userCall.set(calleeId, callId);

  // ring timeout — no answer in 45s counts as a missed call
  setTimeout(() => {
    const call = calls.get(callId);
    if (call?.status === "ringing") endCallFor(callId, "missed");
  }, 45_000);

  emitToUser(calleeId, SOCKET_EVENTS.CALL_INCOMING, {
    callId,
    caller: { id: callerId, username: socket.data.user.username },
  });
  ack?.({ ok: true });
}

async function onCallAccept(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = z.object({ callId: callIdSchema }).safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { callId } = parsed.data;
  const userId = socket.data.user.id as string;
  const call = calls.get(callId);
  if (!call || call.calleeId !== userId || call.status !== "ringing") {
    return fail(ack, "Call not found");
  }
  call.status = "active";
  emitToUser(call.callerId, SOCKET_EVENTS.CALL_ACCEPTED, { callId });
  ack?.({ ok: true });
}

async function onCallReject(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = z.object({ callId: callIdSchema }).safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { callId } = parsed.data;
  const userId = socket.data.user.id as string;
  const call = calls.get(callId);
  if (!call || call.calleeId !== userId || call.status !== "ringing") {
    return fail(ack, "Call not found");
  }
  deleteCall(callId);
  emitToUser(call.callerId, SOCKET_EVENTS.CALL_REJECTED, { callId });
  ack?.({ ok: true });
}

async function onCallEnd(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = z.object({ callId: callIdSchema, reason: z.string().max(64).optional() }).safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { callId, reason } = parsed.data;
  const userId = socket.data.user.id as string;
  const call = calls.get(callId);
  if (!call || !callPeer(call, userId)) return fail(ack, "Call not found");
  endCallFor(callId, reason ?? "ended", userId);
  ack?.({ ok: true });
}

async function onCallSignal(socket: Socket, payload: unknown, ack?: (r: Ack) => void) {
  const parsed = callSignalSchema.safeParse(payload);
  if (!parsed.success) return fail(ack, "Invalid payload");
  const { callId, type, payload: signalPayload } = parsed.data;
  const userId = socket.data.user.id as string;
  const call = calls.get(callId);
  const peerId = call ? callPeer(call, userId) : null;
  if (!call || !peerId) return fail(ack, "Call not found");
  emitToUser(peerId, SOCKET_EVENTS.CALL_SIGNAL, { callId, from: userId, type, payload: signalPayload });
  ack?.({ ok: true });
}

/** End any call a user is part of (called when their last socket disconnects). */
export function endCallsForUser(userId: string, reason = "disconnected") {
  const callId = userCall.get(userId);
  if (callId) endCallFor(callId, reason);
}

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

/** Emit an event to a user's personal room (delivered to all their sockets). */
export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

/** Force all of a user's sockets out of a conversation room (membership revoked). */
export function ejectFromConversationRoom(userId: string, conversationId: string) {
  io?.in(`user:${userId}`).socketsLeave(`conv:${conversationId}`);
}

/** Emit an event to every recipient's personal room (works even if they haven't opened the conv view). */
export async function emitToConversation(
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
  const { conversationId, content, replyToId, messageType, attachments } = parsed.data;
  const userId = socket.data.user.id as string;

  const convo = await isParticipant(conversationId, userId);
  if (!convo) return fail(ack, "Conversation not found");

  // DM/group conversations are disabled while either side has blocked the other
  if (convo.type !== "channel") {
    const others = convo.participants.filter((p) => p.toString() !== userId);
    for (const other of others) {
      const blocked = await Block.exists({
        $or: [
          { blockerId: userId, blockedId: other },
          { blockerId: other, blockedId: userId },
        ],
      });
      if (blocked) return fail(ack, "Cannot message this user");
    }
  }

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
    attachments: attachments ?? [],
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
    socket.on(SOCKET_EVENTS.CALL_INVITE, guard(onCallInvite)(socket));
    socket.on(SOCKET_EVENTS.CALL_ACCEPT, guard(onCallAccept)(socket));
    socket.on(SOCKET_EVENTS.CALL_REJECT, guard(onCallReject)(socket));
    socket.on(SOCKET_EVENTS.CALL_END, guard(onCallEnd)(socket));
    socket.on(SOCKET_EVENTS.CALL_SIGNAL, guard(onCallSignal)(socket));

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
      endCallsForUser(userId, "disconnected");
    }
  }

  return io;
}
