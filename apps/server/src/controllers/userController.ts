import type { Request, Response } from "express";
import mongoose from "mongoose";
import { searchUsersSchema } from "@chatty/shared";
import { User } from "../models/User.js";
import { notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";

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
  const users = await User.find({
    _id: { $ne: new mongoose.Types.ObjectId(req.userDoc!._id.toString()) },
    $or: [{ username: regex }, { email: regex }],
  })
    .select("username avatar status lastSeen")
    .limit(20);
  res.json({ users: users.map(toPublic) });
}

export async function getUser(req: Request, res: Response) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw notFound("User not found");
  const user = await User.findById(id).select("username avatar status lastSeen");
  if (!user) throw notFound("User not found");
  res.json({ user: toPublic(user) });
}
