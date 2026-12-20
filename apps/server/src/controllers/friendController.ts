import type { Response } from "express";
import mongoose from "mongoose";
import { SOCKET_EVENTS, type FriendRequestDTO, type FriendDTO, type BlockedUserDTO, type PublicUser } from "@chatty/shared";
import { FriendRequest } from "../models/FriendRequest.js";
import { Friendship, friendshipPair } from "../models/Friendship.js";
import { Block } from "../models/Block.js";
import { User } from "../models/User.js";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";
import { toPublicUser } from "../services/userService.js";
import { areFriends, isBlockedEitherWay, toObjectId } from "../services/friendService.js";
import { emitToUser } from "../sockets/index.js";
import type { IUser } from "../models/User.js";

function pub(u: IUser | mongoose.Types.ObjectId | null | undefined): PublicUser | null {
  if (!u || typeof u === "string" || u instanceof mongoose.Types.ObjectId) return null;
  const doc = u as IUser;
  if (!doc.username) return null;
  return toPublicUser(doc);
}

function requestDTO(r: {
  _id: mongoose.Types.ObjectId;
  requesterId: unknown;
  addresseeId: unknown;
  status: string;
  createdAt: Date;
}): FriendRequestDTO | null {
  const requester = pub(r.requesterId as IUser);
  const addressee = pub(r.addresseeId as IUser);
  if (!requester || !addressee) return null;
  return {
    id: r._id.toString(),
    requester,
    addressee,
    status: r.status as FriendRequestDTO["status"],
    createdAt: r.createdAt.toISOString(),
  };
}

const userSelect = "username avatar status lastSeen email";

export async function sendRequest(req: AuthedRequest, res: Response) {
  const targetId = req.params.userId;
  const me = req.userDoc!;
  if (!mongoose.isValidObjectId(targetId)) throw badRequest("Invalid user id");
  if (targetId === me._id.toString()) throw badRequest("Cannot send a friend request to yourself");

  const target = await User.findById(targetId).select(userSelect);
  if (!target) throw notFound("User not found");
  if (await isBlockedEitherWay(me._id.toString(), targetId)) throw forbidden("Cannot send a friend request to this user");
  if (await areFriends(me._id.toString(), targetId)) throw conflict("Already friends");

  const meId = toObjectId(me._id.toString());
  const otherId = toObjectId(targetId);
  const [outgoing, incoming] = await Promise.all([
    FriendRequest.exists({ requesterId: meId, addresseeId: otherId, status: "pending" }),
    FriendRequest.exists({ requesterId: otherId, addresseeId: meId, status: "pending" }),
  ]);
  if (outgoing) throw conflict("Friend request already sent");
  if (incoming) throw conflict("This user has already sent you a friend request");

  const request = await FriendRequest.create({ requesterId: meId, addresseeId: otherId, status: "pending" });
  const populated = await FriendRequest.findById(request._id)
    .populate({ path: "requesterId", select: userSelect })
    .populate({ path: "addresseeId", select: userSelect });
  const dto = requestDTO(populated!);
  if (dto) emitToUser(targetId, SOCKET_EVENTS.FRIEND_REQUEST, { request: dto });
  res.status(201).json({ request: dto });
}

export async function listIncoming(req: AuthedRequest, res: Response) {
  const meId = toObjectId(req.userDoc!._id.toString());
  const requests = await FriendRequest.find({ addresseeId: meId, status: "pending" })
    .sort({ createdAt: -1 })
    .populate({ path: "requesterId", select: userSelect })
    .populate({ path: "addresseeId", select: userSelect });
  res.json({ requests: requests.map(requestDTO).filter(Boolean) });
}

export async function listOutgoing(req: AuthedRequest, res: Response) {
  const meId = toObjectId(req.userDoc!._id.toString());
  const requests = await FriendRequest.find({ requesterId: meId, status: "pending" })
    .sort({ createdAt: -1 })
    .populate({ path: "requesterId", select: userSelect })
    .populate({ path: "addresseeId", select: userSelect });
  res.json({ requests: requests.map(requestDTO).filter(Boolean) });
}

async function findPendingForUser(requestId: string, userId: string) {
  if (!mongoose.isValidObjectId(requestId)) throw notFound("Friend request not found");
  const request = await FriendRequest.findOne({
    _id: requestId,
    status: "pending",
    $or: [{ requesterId: userId }, { addresseeId: userId }],
  });
  if (!request) throw notFound("Friend request not found");
  return request;
}

export async function acceptRequest(req: AuthedRequest, res: Response) {
  const me = req.userDoc!;
  const request = await findPendingForUser(req.params.requestId, me._id.toString());
  if (request.addresseeId.toString() !== me._id.toString()) {
    throw forbidden("Only the recipient can accept a friend request");
  }
  if (await isBlockedEitherWay(request.requesterId.toString(), request.addresseeId.toString())) {
    throw forbidden("Cannot accept this request");
  }

  const { userA, userB } = friendshipPair(
    request.requesterId.toString(),
    request.addresseeId.toString()
  );
  await Friendship.updateOne({ userA, userB }, { $setOnInsert: { userA, userB } }, { upsert: true });
  request.status = "accepted";
  await request.save();

  const requester = await User.findById(request.requesterId).select("username avatar status lastSeen");
  emitToUser(request.requesterId.toString(), SOCKET_EVENTS.FRIEND_ACCEPTED, { user: toPublicUser(me) });
  if (requester) {
    emitToUser(me._id.toString(), SOCKET_EVENTS.FRIEND_ACCEPTED, { user: toPublicUser(requester) });
  }
  res.json({ ok: true });
}

export async function rejectRequest(req: AuthedRequest, res: Response) {
  const me = req.userDoc!;
  const request = await findPendingForUser(req.params.requestId, me._id.toString());
  if (request.addresseeId.toString() !== me._id.toString()) {
    throw forbidden("Only the recipient can reject a friend request");
  }
  request.status = "rejected";
  await request.save();
  emitToUser(request.requesterId.toString(), SOCKET_EVENTS.FRIEND_REQUEST_UPDATE, {
    requestId: request._id.toString(),
    status: "rejected",
  });
  res.json({ ok: true });
}

export async function cancelRequest(req: AuthedRequest, res: Response) {
  const me = req.userDoc!;
  const request = await findPendingForUser(req.params.requestId, me._id.toString());
  if (request.requesterId.toString() !== me._id.toString()) {
    throw forbidden("Only the sender can cancel a friend request");
  }
  await FriendRequest.deleteOne({ _id: request._id });
  emitToUser(request.addresseeId.toString(), SOCKET_EVENTS.FRIEND_REQUEST_UPDATE, {
    requestId: request._id.toString(),
    status: "cancelled",
  });
  res.json({ ok: true });
}

export async function listFriends(req: AuthedRequest, res: Response) {
  const me = req.userDoc!._id;
  const friendships = await Friendship.find({ $or: [{ userA: me }, { userB: me }] })
    .sort({ createdAt: -1 })
    .populate({ path: "userA", select: userSelect })
    .populate({ path: "userB", select: userSelect });

  const meId = me.toString();
  const friends: FriendDTO[] = friendships
    .map((f) => {
      const a = f.userA as unknown as IUser;
      const b = f.userB as unknown as IUser;
      const friendUser = a._id.toString() === meId ? b : a;
      if (!friendUser.username) return null;
      return {
        id: f._id.toString(),
        user: toPublicUser(friendUser),
        createdAt: f.createdAt.toISOString(),
      };
    })
    .filter((f): f is FriendDTO => !!f && f.user.id !== meId);

  res.json({ friends });
}

export async function removeFriend(req: AuthedRequest, res: Response) {
  const me = req.userDoc!._id.toString();
  const targetId = req.params.userId;
  if (!mongoose.isValidObjectId(targetId)) throw badRequest("Invalid user id");
  const { userA, userB } = friendshipPair(me, targetId);
  const result = await Friendship.deleteOne({ userA, userB });
  if (result.deletedCount === 0) throw notFound("Friendship not found");
  emitToUser(me, SOCKET_EVENTS.FRIEND_REMOVED, { friendId: targetId });
  emitToUser(targetId, SOCKET_EVENTS.FRIEND_REMOVED, { friendId: me });
  res.json({ ok: true });
}
