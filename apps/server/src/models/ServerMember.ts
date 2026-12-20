import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IServerMember extends Document {
  serverId: Types.ObjectId;
  userId: Types.ObjectId;
  nickname?: string | null;
  roles: string[];
  joinedAt: Date;
}

const serverMemberSchema = new Schema<IServerMember>(
  {
    serverId: { type: Schema.Types.ObjectId, ref: "Server", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    nickname: { type: String, default: null, maxlength: 64 },
    roles: { type: [String], default: ["member"] },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: false, collection: "server_members" }
);

serverMemberSchema.index({ serverId: 1, userId: 1 }, { unique: true });

export const ServerMember: Model<IServerMember> = mongoose.model<IServerMember>(
  "ServerMember",
  serverMemberSchema
);
