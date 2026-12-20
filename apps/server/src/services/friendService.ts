import mongoose from "mongoose";
import type { FriendRelation } from "@chatty/shared";
import { Friendship, friendshipPair } from "../models/Friendship.js";
import { FriendRequest } from "../models/FriendRequest.js";
import { Block } from "../models/Block.js";

export function toObjectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

export async function areFriends(a: string, b: string): Promise<boolean> {
  const { userA, userB } = friendshipPair(a, b);
  return !!(await Friendship.exists({ userA, userB }));
}

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const [x, y] = [toObjectId(a), toObjectId(b)];
  return !!(await Block.exists({
    $or: [
      { blockerId: x, blockedId: y },
      { blockerId: y, blockedId: x },
    ],
  }));
}

/** Relationship of `me` toward `other`, for search results and UI states. */
export async function getRelation(me: string, other: string): Promise<FriendRelation> {
  if (me === other) return "self";
  const [{ userA, userB }, meId, otherId] = [friendshipPair(me, other), toObjectId(me), toObjectId(other)];

  if (await Friendship.exists({ userA, userB })) return "friend";

  const [outgoing, incoming, iBlocked, theyBlocked] = await Promise.all([
    FriendRequest.exists({ requesterId: meId, addresseeId: otherId, status: "pending" }),
    FriendRequest.exists({ requesterId: otherId, addresseeId: meId, status: "pending" }),
    Block.exists({ blockerId: meId, blockedId: otherId }),
    Block.exists({ blockerId: otherId, blockedId: meId }),
  ]);
  if (outgoing) return "pending_outgoing";
  if (incoming) return "pending_incoming";
  if (iBlocked) return "blocked";
  if (theyBlocked) return "blocked_by";
  return "none";
}

/** Batch relations for a list of user ids (used by user search). */
export async function getRelations(me: string, others: string[]): Promise<Map<string, FriendRelation>> {
  const map = new Map<string, FriendRelation>();
  const ids = others.filter((id) => id !== me);
  for (const id of others) if (id === me) map.set(id, "self");
  if (ids.length === 0) return map;

  const meId = toObjectId(me);
  const otherIds = ids.map(toObjectId);

  const [friendships, outgoing, incoming, myBlocks, theirBlocks] = await Promise.all([
    Friendship.find({
      $or: ids.map((id) => {
        const { userA, userB } = friendshipPair(me, id);
        return { userA, userB };
      }),
    }).select("userA userB"),
    FriendRequest.find({ requesterId: meId, addresseeId: { $in: otherIds }, status: "pending" }).select("addresseeId"),
    FriendRequest.find({ requesterId: { $in: otherIds }, addresseeId: meId, status: "pending" }).select("requesterId"),
    Block.find({ blockerId: meId, blockedId: { $in: otherIds } }).select("blockedId"),
    Block.find({ blockerId: { $in: otherIds }, blockedId: meId }).select("blockerId"),
  ]);

  const friendSet = new Set(friendships.map((f) => (f.userA.toString() === me ? f.userB.toString() : f.userA.toString())));
  const outSet = new Set(outgoing.map((r) => r.addresseeId.toString()));
  const inSet = new Set(incoming.map((r) => r.requesterId.toString()));
  const myBlockSet = new Set(myBlocks.map((b) => b.blockedId.toString()));
  const theirBlockSet = new Set(theirBlocks.map((b) => b.blockerId.toString()));

  for (const id of ids) {
    map.set(
      id,
      friendSet.has(id)
        ? "friend"
        : outSet.has(id)
          ? "pending_outgoing"
          : inSet.has(id)
            ? "pending_incoming"
            : myBlockSet.has(id)
              ? "blocked"
              : theirBlockSet.has(id)
                ? "blocked_by"
                : "none"
    );
  }
  return map;
}
