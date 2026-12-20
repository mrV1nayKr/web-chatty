import type { Request, Response } from "express";
import mongoose from "mongoose";
import { searchUsersSchema, SOCKET_EVENTS, type BlockedUserDTO } from "@chatty/shared";
import { User } from "../models/User.js";
import { Block } from "../models/Block.js";
import { Friendship, friendshipPair } from "../models/Friendship.js";
import { FriendRequest } from "../models/FriendRequest.js";
import { randomBytes } from "crypto";
import { badRequest, notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";
import { toPublicUser } from "../services/userService.js";
import type { IUser } from "../models/User.js";
import { getRelations, toObjectId } from "../services/friendService.js";
import { emitToUser } from "../sockets/index.js";

function toPublic(u: {
  _id: mongoose.Types.ObjectId;
  username: string;
  avatar?: string | null;
  status: string;
  lastSeen?: Date | null;
}) {
  return {
    id: u._id.toString(),
    username: u.username,
    avatar: u.avatar ?? null,
    status: u.status,
    lastSeen: u.lastSeen?.toISOString(),
  };
}

export async function searchUsers(req: AuthedRequest, res: Response) {
  const { q } = searchUsersSchema.parse(req.query);
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const meId = req.userDoc!._id.toString();
  const users = await User.find({
    _id: { $ne: new mongoose.Types.ObjectId(meId) },
    $or: [{ username: regex }],
  })
    .select("username avatar status lastSeen")
    .limit(20);

  const relations = await getRelations(
    meId,
    users.map((u) => u._id.toString())
  );
  res.json({
    users: users.map((u) => ({
      ...toPublic(u),
      relation: relations.get(u._id.toString()) ?? "none",
    })),
  });
}

export async function getMyInvite(req: AuthedRequest, res: Response) {
  const me = req.userDoc!;
  if (!me.inviteCode) {
    me.inviteCode = randomBytes(9).toString("base64url");
    await me.save();
  }
  res.json({ code: me.inviteCode });
}

export async function getUserByInvite(req: AuthedRequest, res: Response) {
  const { code } = req.params;
  const user = await User.findOne({ inviteCode: code }).select("username avatar status lastSeen");
  if (!user) throw notFound("Invite not found");
  const meId = req.userDoc!._id.toString();
  const relation = await getRelations(meId, [user._id.toString()]);
  res.json({ user: { ...toPublic(user), relation: relation.get(user._id.toString()) ?? "none" } });
}

export async function getUser(req: Request, res: Response) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw notFound("User not found");
  const user = await User.findById(id).select("username avatar status lastSeen");
  if (!user) throw notFound("User not found");
  res.json({ user: toPublic(user) });
}

export async function blockUser(req: AuthedRequest, res: Response) {
  const targetId = req.params.userId;
  const me = req.userDoc!;
  if (!mongoose.isValidObjectId(targetId)) throw badRequest("Invalid user id");
  if (targetId === me._id.toString()) throw badRequest("Cannot block yourself");
  const target = await User.findById(targetId).select("username avatar status lastSeen");
  if (!target) throw notFound("User not found");

  const meId = toObjectId(me._id.toString());
  const otherId = toObjectId(targetId);
  await Block.updateOne(
    { blockerId: meId, blockedId: otherId },
    { $setOnInsert: { blockerId: meId, blockedId: otherId } },
    { upsert: true }
  );

  // blocking also removes any friendship and pending requests between the users
  const { userA, userB } = friendshipPair(me._id.toString(), targetId);
  const wasFriend = (await Friendship.deleteOne({ userA, userB })).deletedCount > 0;
  await FriendRequest.deleteMany({
    status: "pending",
    $or: [
      { requesterId: meId, addresseeId: otherId },
      { requesterId: otherId, addresseeId: meId },
    ],
  });

  if (wasFriend) {
    emitToUser(me._id.toString(), SOCKET_EVENTS.FRIEND_REMOVED, { friendId: targetId });
    emitToUser(targetId, SOCKET_EVENTS.FRIEND_REMOVED, { friendId: me._id.toString() });
  }
  emitToUser(targetId, SOCKET_EVENTS.FRIEND_BLOCKED, { userId: me._id.toString() });
  res.status(201).json({ ok: true });
}

export async function unblockUser(req: AuthedRequest, res: Response) {
  const targetId = req.params.userId;
  const meId = req.userDoc!._id.toString();
  if (!mongoose.isValidObjectId(targetId)) throw badRequest("Invalid user id");
  const result = await Block.deleteOne({
    blockerId: toObjectId(meId),
    blockedId: toObjectId(targetId),
  });
  if (result.deletedCount === 0) throw notFound("Block not found");
  res.json({ ok: true });
}

export async function listBlocked(req: AuthedRequest, res: Response) {
  const meId = toObjectId(req.userDoc!._id.toString());
  const blocks = await Block.find({ blockerId: meId })
    .sort({ createdAt: -1 })
    .populate({ path: "blockedId", select: "username avatar status lastSeen" });
  const list: BlockedUserDTO[] = [];
  for (const b of blocks) {
    const u = b.blockedId as unknown as IUser | null;
    if (u?.username) {
      list.push({ id: b._id.toString(), user: toPublicUser(u), createdAt: b.createdAt.toISOString() });
    }
  }
  res.json({ blocked: list });
}
