import type { Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import type { ChannelDTO, ServerDTO, ServerMemberDTO } from "@chatty/shared";
import { Server } from "../models/Server.js";
import { ServerMember, type IServerMember } from "../models/ServerMember.js";
import { Channel, type IChannel } from "../models/Channel.js";
import { Conversation } from "../models/Conversation.js";
import { User } from "../models/User.js";
import { badRequest, forbidden, notFound } from "../utils/errors.js";
import type { AuthedRequest } from "../middleware/auth.js";
import { toPublicUser } from "../services/userService.js";

const createServerSchema = z.object({ name: z.string().min(2).max(64) });
const createChannelSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/, "Channel names may only contain lowercase letters, numbers, _ and -"),
  type: z.enum(["text", "voice"]).default("text"),
  topic: z.string().max(256).optional(),
});
const joinSchema = z.object({ serverId: z.string().min(1) });

function me(req: AuthedRequest) {
  return req.userDoc!._id;
}

function toChannelDTO(c: IChannel): ChannelDTO {
  return {
    id: c._id.toString(),
    serverId: c.serverId.toString(),
    name: c.name,
    type: c.type,
    topic: c.topic ?? null,
    position: c.position,
    conversationId: c.conversationId?.toString() ?? null,
  };
}

async function toServerDTO(
  server: { _id: mongoose.Types.ObjectId; name: string; icon?: string | null; ownerId: mongoose.Types.ObjectId; createdAt: Date },
  channels: IChannel[],
  userId: mongoose.Types.ObjectId,
  opts: { includeMembers?: boolean } = {}
): Promise<ServerDTO> {
  const dto: ServerDTO = {
    id: server._id.toString(),
    name: server.name,
    icon: server.icon ?? null,
    ownerId: server.ownerId.toString(),
    isOwner: server.ownerId.toString() === userId.toString(),
    channels: channels.map(toChannelDTO),
    createdAt: server.createdAt.toISOString(),
  };

  const memberDocs = await ServerMember.find({ serverId: server._id }).sort({ joinedAt: 1 });
  dto.memberCount = memberDocs.length;

  if (opts.includeMembers) {
    const users = await User.find({ _id: { $in: memberDocs.map((m) => m.userId) } }).select(
      "username avatar status lastSeen"
    );
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    dto.members = memberDocs
      .map((m) => {
        const u = byId.get(m.userId.toString());
        if (!u) return null;
        const member: ServerMemberDTO = {
          user: toPublicUser(u as never),
          nickname: m.nickname ?? null,
          roles: m.roles,
          joinedAt: m.joinedAt?.toISOString() ?? new Date().toISOString(),
        };
        return member;
      })
      .filter((m): m is ServerMemberDTO => m !== null);
  }
  return dto;
}

async function requireMember(serverId: string, userId: mongoose.Types.ObjectId) {
  if (!mongoose.isValidObjectId(serverId)) throw notFound("Server not found");
  const member = await ServerMember.findOne({ serverId, userId });
  if (!member) throw forbidden("You are not a member of this server");
  return member;
}

async function requireOwner(serverId: string, userId: mongoose.Types.ObjectId) {
  const member = await requireMember(serverId, userId);
  const server = await Server.findById(serverId);
  if (!server) throw notFound("Server not found");
  if (server.ownerId.toString() !== userId.toString() && !member.roles.includes("admin")) {
    throw forbidden("Only the server owner can do this");
  }
  return { server, member };
}

async function createChannelFor(
  serverId: mongoose.Types.ObjectId,
  name: string,
  type: "text" | "voice",
  position: number,
  topic?: string
) {
  const channel = await Channel.create({ serverId, name, type, position, topic: topic ?? null });
  if (type === "text") {
    const convo = await Conversation.create({
      type: "channel",
      serverId,
      channelId: channel._id,
      participants: [],
    });
    channel.conversationId = convo._id;
    await channel.save();
  }
  return channel;
}

export async function listServers(req: AuthedRequest, res: Response) {
  const memberships = await ServerMember.find({ userId: me(req) }).select("serverId");
  const serverIds = memberships.map((m) => m.serverId);
  const servers = await Server.find({ _id: { $in: serverIds } }).sort({ createdAt: 1 });
  const channels = await Channel.find({ serverId: { $in: serverIds } }).sort({ position: 1, createdAt: 1 });

  const result: ServerDTO[] = [];
  for (const s of servers) {
    result.push(
      await toServerDTO(s, channels.filter((c) => c.serverId.toString() === s._id.toString()), me(req))
    );
  }
  res.json({ servers: result });
}

export async function createServer(req: AuthedRequest, res: Response) {
  const { name } = createServerSchema.parse(req.body);
  const userId = me(req);

  const server = await Server.create({ name, ownerId: userId });
  await ServerMember.create({
    serverId: server._id,
    userId,
    roles: ["owner", "admin"],
  });
  await createChannelFor(server._id, "general", "text", 0, "General discussion");
  await createChannelFor(server._id, "general-voice", "voice", 1);

  const channels = await Channel.find({ serverId: server._id }).sort({ position: 1 });
  res.status(201).json({ server: await toServerDTO(server, channels, userId, { includeMembers: true }) });
}

export async function getServer(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  await requireMember(id, me(req));
  const server = await Server.findById(id);
  if (!server) throw notFound("Server not found");
  const channels = await Channel.find({ serverId: server._id }).sort({ position: 1, createdAt: 1 });
  res.json({ server: await toServerDTO(server, channels, me(req), { includeMembers: true }) });
}

export async function createChannel(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const { name, type, topic } = createChannelSchema.parse(req.body);
  await requireOwner(id, me(req));

  const count = await Channel.countDocuments({ serverId: id });
  const channel = await createChannelFor(new mongoose.Types.ObjectId(id), name, type, count, topic);
  res.status(201).json({ channel: toChannelDTO(channel) });
}

export async function deleteChannel(req: AuthedRequest, res: Response) {
  const { id, channelId } = req.params;
  await requireOwner(id, me(req));
  const channel = await Channel.findOne({ _id: channelId, serverId: id });
  if (!channel) throw notFound("Channel not found");
  if (channel.type === "text" && channel.conversationId) {
    await Conversation.deleteOne({ _id: channel.conversationId });
  }
  await Channel.deleteOne({ _id: channel._id });
  res.json({ ok: true });
}

export async function joinServer(req: AuthedRequest, res: Response) {
  const { serverId } = joinSchema.parse(req.body);
  if (!mongoose.isValidObjectId(serverId)) throw badRequest("Invalid server id");
  const server = await Server.findById(serverId);
  if (!server) throw notFound("Server not found");

  await ServerMember.findOneAndUpdate(
    { serverId: server._id, userId: me(req) },
    { $setOnInsert: { roles: ["member"], joinedAt: new Date() } },
    { upsert: true, new: true }
  );

  const channels = await Channel.find({ serverId: server._id }).sort({ position: 1 });
  res.json({ server: await toServerDTO(server, channels, me(req)) });
}

export async function leaveServer(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const server = await Server.findById(id);
  if (!server) throw notFound("Server not found");
  if (server.ownerId.toString() === me(req).toString()) {
    throw badRequest("Server owner cannot leave — transfer ownership or delete the server first");
  }
  await ServerMember.deleteOne({ serverId: id, userId: me(req) });
  res.json({ ok: true });
}
