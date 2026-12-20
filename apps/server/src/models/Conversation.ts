import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { ConversationType } from "@chatty/shared";

export interface IConversation extends Document {
  type: ConversationType;
  participants: Types.ObjectId[];
  dmKey?: string; // deterministic key for 1:1 DMs: "idA_idB" (sorted)
  lastMessage?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    type: {
      type: String,
      enum: ["dm", "group", "server"],
      default: "dm",
      required: true,
    },
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    dmKey: { type: String, index: true },
    lastMessage: { type: Schema.Types.ObjectId, ref: "Message", default: null },
  },
  { timestamps: true, collection: "conversations" }
);

conversationSchema.index({ participants: 1 });
conversationSchema.index({ type: 1, dmKey: 1 }, { unique: true, sparse: true });

export const Conversation: Model<IConversation> = mongoose.model<IConversation>(
  "Conversation",
  conversationSchema
);
