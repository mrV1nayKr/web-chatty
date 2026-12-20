import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { ConversationType } from "@chatty/shared";

export interface IConversation extends Document {
  type: ConversationType;
  participants: Types.ObjectId[];
  dmKey?: string; // deterministic key for 1:1 DMs: "idA_idB" (sorted)
  serverId?: Types.ObjectId | null; // set when type === 'channel'
  channelId?: Types.ObjectId | null;
  lastMessage?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    type: {
      type: String,
      enum: ["dm", "group", "server", "channel"],
      default: "dm",
      required: true,
    },
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    dmKey: { type: String, index: true },
    serverId: { type: Schema.Types.ObjectId, ref: "Server", default: null, index: true },
    channelId: { type: Schema.Types.ObjectId, ref: "Channel", default: null },
    lastMessage: { type: Schema.Types.ObjectId, ref: "Message", default: null },
  },
  { timestamps: true, collection: "conversations" }
);

conversationSchema.index({ participants: 1 });
conversationSchema.index({ type: 1, dmKey: 1 }, { unique: true, partialFilterExpression: { type: "dm" } });

export const Conversation: Model<IConversation> = mongoose.model<IConversation>(
  "Conversation",
  conversationSchema
);
