import type { Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { User } from "../models/User.js";
import { SOCKET_EVENTS } from "@chatty/shared";
import { serializeConversation, canAccessConversation } from "./conversationController.js";
import { areFriends } from "../services/friendService.js";
import { emitToUser, ejectFromConversationRoom } from "../sockets/index.js";
import { badRequest, forbidden, notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";

/* --------------------------------- helpers --------------------------------- */

const MAX_GROUP_MEMBERS = 50;
const AVATAR_URL_RE = /^\/uploads\/[\w.-]+$/;

export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(64),
  memberIds: z.array(z.string().min(1)).min(1).max(MAX_GROUP_MEMBERS - 1),
  avatar: z.string().regex(AVATAR_URL_RE, "Invalid avatar url").optional(),
});

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(64).optional(),
    avatar: z.string().regex(AVATAR_URL_RE, "Invalid avatar url").nullable().optional(),
  })
  .refine((d) => d.name !== undefined || d.avatar !== undefined, { message: "Nothing to update" });

export const addMembersSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(MAX_GROUP_MEMBERS),
});

async function loadGroup(req: AuthedRequest) {
  const id = req.params.id;
  if (!mongoose.isValidObjectId(id)) throw notFound("Group not found");
  const convo = await Conversation.findById(id);
  if (!convo || convo.type !== "group") throw notFound("Group not found");
  const me = req.userDoc!._id.toString();
  if (!(await canAccessConversation(convo, me))) throw forbidden("Not a member of this group");
  return { convo, me };
}

function isOwner(convo: { ownerId?: mongoose.Types.ObjectId | null }, me: string) {
  return convo.ownerId?.toString() === me;
}

function isAdmin(convo: { admins?: mongoose.Types.ObjectId[] }, me: string) {
  return (convo.admins ?? []).some((a) => a.toString() === me);
}

function requireAdminOrOwner(convo: { ownerId?: mongoose.Types.ObjectId | null; admins?: mongoose.Types.ObjectId[] }, me: string) {
  if (!isOwner(convo, me) && !isAdmin(convo, me)) throw forbidden("Admin privileges required");
}

async function freshSerialized(convoId: string) {
  const c = await Conversation.findById(convoId)
    .populate({ path: "participants", select: "username avatar status lastSeen" })
    .populate({ path: "lastMessage", populate: { path: "senderId", select: "username avatar" } });
  return c ? serializeConversation(c as never) : null;
}

/** Push conversation:updated + member events to the given user ids. */
async function pushGroupEvents(
  convoId: string,
  userIds: string[],
  memberEvent?: { event: string; userId: string }
) {
  const serialized = await freshSerialized(convoId);
  if (!serialized) return;
  for (const uid of userIds) {
    emitToUser(uid, SOCKET_EVENTS.CONVERSATION_UPDATED, serialized);
    if (memberEvent) {
      emitToUser(uid, memberEvent.event, {
        conversationId: convoId,
        userId: memberEvent.userId,
        conversation: serialized,
      });
    }
  }
}

/* --------------------------------- routes ---------------------------------- */

export const setAdminSchema = z.object({ isAdmin: z.boolean() });
export const transferSchema = z.object({ userId: z.string().min(1) });

export async function createGroup(req: AuthedRequest, res: Response) {
  const { name, memberIds, avatar } = req.body as z.infer<typeof createGroupSchema>;
  const me = req.userDoc!._id;
  const meId = me.toString();

  const uniqueIds = [...new Set(memberIds)].filter((id) => id !== meId);
  if (uniqueIds.length === 0) throw badRequest("Select at least one friend");

  // every initial member must be an accepted friend of the creator
  for (const id of uniqueIds) {
    if (!mongoose.isValidObjectId(id)) throw badRequest("Invalid member id");
    if (!(await areFriends(meId, id))) throw forbidden("You can only add your friends to a group");
  }

  const users = await User.find({ _id: { $in: uniqueIds } }).select("_id");
  if (users.length !== uniqueIds.length) throw notFound("One or more users not found");

  const convo = await Conversation.create({
    type: "group",
    name,
    avatar: avatar ?? null,
    ownerId: me,
    admins: [],
    participants: [me, ...uniqueIds.map((id) => new mongoose.Types.ObjectId(id))],
  });

  const serialized = await freshSerialized(convo._id.toString());
  res.status(201).json({ conversation: serialized });
}

export async function getGroup(req: AuthedRequest, res: Response) {
  const { convo } = await loadGroup(req);
  const serialized = await freshSerialized(convo._id.toString());
  res.json({ conversation: serialized });
}

export async function updateGroup(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  requireAdminOrOwner(convo, me);
  const { name, avatar } = req.body as z.infer<typeof updateGroupSchema>;

  if (name !== undefined) convo.name = name;
  if (avatar !== undefined) convo.avatar = avatar;
  await convo.save();

  const memberIds = convo.participants.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), memberIds);
  res.json({ conversation: await freshSerialized(convo._id.toString()) });
}

export async function addMembers(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  requireAdminOrOwner(convo, me);
  const { userIds } = req.body as z.infer<typeof addMembersSchema>;

  const existing = new Set(convo.participants.map((p) => p.toString()));
  const candidates = [...new Set(userIds)].filter((id) => {
    if (id === me || existing.has(id)) return false;
    return mongoose.isValidObjectId(id);
  });
  if (candidates.length === 0) throw badRequest("No new members to add");
  if (convo.participants.length + candidates.length > MAX_GROUP_MEMBERS) {
    throw badRequest(`Groups are limited to ${MAX_GROUP_MEMBERS} members`);
  }

  // added users must be friends of the requester
  for (const id of candidates) {
    if (!(await areFriends(me, id))) throw forbidden("You can only add your friends to a group");
  }
  const users = await User.find({ _id: { $in: candidates } }).select("_id");
  if (users.length !== candidates.length) throw notFound("One or more users not found");

  convo.participants.push(...users.map((u) => u._id));
  await convo.save();

  const memberIds = convo.participants.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), memberIds, {
    event: SOCKET_EVENTS.GROUP_MEMBER_ADDED,
    userId: me,
  });
  res.json({ conversation: await freshSerialized(convo._id.toString()) });
}

export async function removeMember(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  const targetId = req.params.userId;
  if (!mongoose.isValidObjectId(targetId)) throw notFound("Member not found");
  const isSelf = targetId === me;
  const targetIsOwner = isOwner(convo, targetId);
  const targetIsAdmin = isAdmin(convo, targetId);

  if (isSelf) {
    // self-removal is handled by leaveGroup
    throw badRequest("Use leave group to remove yourself");
  }
  if (!convo.participants.some((p) => p.toString() === targetId)) throw notFound("Member not found");

  const actorIsOwner = isOwner(convo, me);
  const actorIsAdmin = isAdmin(convo, me);
  if (!actorIsOwner && !actorIsAdmin) throw forbidden("Admin privileges required");
  // admins can only remove regular members; owner can remove anyone but themselves
  if (!actorIsOwner && (targetIsOwner || targetIsAdmin)) {
    throw forbidden("Admins cannot remove the owner or other admins");
  }

  convo.participants = convo.participants.filter((p) => p.toString() !== targetId);
  convo.admins = (convo.admins ?? []).filter((a) => a.toString() !== targetId);
  await convo.save();

  const remaining = convo.participants.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), remaining, {
    event: SOCKET_EVENTS.GROUP_MEMBER_REMOVED,
    userId: targetId,
  });
  // the removed user also needs the update so their UI drops the group,
  // and their sockets must leave the conv room so they stop getting typing/read events
  ejectFromConversationRoom(targetId, convo._id.toString());
  const serialized = await freshSerialized(convo._id.toString());
  if (serialized) emitToUser(targetId, SOCKET_EVENTS.CONVERSATION_UPDATED, serialized);
  res.json({ conversation: serialized });
}

export async function leaveGroup(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  if (!convo.participants.some((p) => p.toString() === me)) throw forbidden("Not a member of this group");

  const remaining = convo.participants.filter((p) => p.toString() !== me);

  if (isOwner(convo, me)) {
    if (remaining.length === 0) {
      // sole member leaving — delete the group and its messages
      await Message.deleteMany({ conversationId: convo._id });
      await convo.deleteOne();
      const serialized = { id: convo._id.toString(), deleted: true };
      res.json({ conversation: serialized });
      return;
    }
    // transfer ownership: first admin, else first remaining member
    const nextOwner =
      remaining.find((p) => (convo.admins ?? []).some((a) => a.toString() === p.toString())) ?? remaining[0];
    convo.ownerId = nextOwner;
    convo.admins = (convo.admins ?? []).filter(
      (a) => a.toString() !== nextOwner.toString() && a.toString() !== me
    );
  } else {
    convo.admins = (convo.admins ?? []).filter((a) => a.toString() !== me);
  }

  convo.participants = remaining;
  await convo.save();

  const memberIds = remaining.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), memberIds, {
    event: SOCKET_EVENTS.GROUP_MEMBER_LEFT,
    userId: me,
  });
  ejectFromConversationRoom(me, convo._id.toString());
  const serialized = await freshSerialized(convo._id.toString());
  if (serialized) emitToUser(me, SOCKET_EVENTS.CONVERSATION_UPDATED, serialized);
  res.json({ conversation: serialized });
}

export async function setAdmin(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  if (!isOwner(convo, me)) throw forbidden("Only the owner can manage admins");
  const targetId = req.params.userId;
  const { isAdmin: makeAdmin } = req.body as z.infer<typeof setAdminSchema>;
  if (!mongoose.isValidObjectId(targetId)) throw notFound("Member not found");
  if (targetId === me) throw badRequest("The owner is always an admin");
  if (!convo.participants.some((p) => p.toString() === targetId)) throw notFound("Member not found");

  const admins = new Set((convo.admins ?? []).map((a) => a.toString()));
  if (makeAdmin) admins.add(targetId);
  else admins.delete(targetId);
  convo.admins = [...admins].map((id) => new mongoose.Types.ObjectId(id));
  await convo.save();

  const memberIds = convo.participants.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), memberIds);
  res.json({ conversation: await freshSerialized(convo._id.toString()) });
}

export async function transferOwnership(req: AuthedRequest, res: Response) {
  const { convo, me } = await loadGroup(req);
  if (!isOwner(convo, me)) throw forbidden("Only the owner can transfer ownership");
  const { userId } = req.body as z.infer<typeof transferSchema>;
  if (!mongoose.isValidObjectId(userId)) throw badRequest("Invalid user id");
  if (userId === me) throw badRequest("You already own this group");
  if (!convo.participants.some((p) => p.toString() === userId)) throw notFound("Member not found");

  convo.ownerId = new mongoose.Types.ObjectId(userId);
  convo.admins = (convo.admins ?? []).filter((a) => a.toString() !== userId);
  await convo.save();

  const memberIds = convo.participants.map((p) => p.toString());
  await pushGroupEvents(convo._id.toString(), memberIds);
  res.json({ conversation: await freshSerialized(convo._id.toString()) });
}
