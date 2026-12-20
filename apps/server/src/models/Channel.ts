import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type ChannelType = "text" | "voice";

export interface IChannel extends Document {
  serverId: Types.ObjectId;
  name: string;
  type: ChannelType;
  topic?: string | null;
  position: number;
  conversationId?: Types.ObjectId | null; // text channels get a Conversation for messages
  createdAt: Date;
  updatedAt: Date;
}

const channelSchema = new Schema<IChannel>(
  {
    serverId: { type: Schema.Types.ObjectId, ref: "Server", required: true, index: true },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 64,
      match: /^[a-z0-9_-]+$/,
    },
    type: { type: String, enum: ["text", "voice"], default: "text", required: true },
    topic: { type: String, default: null, maxlength: 256 },
    position: { type: Number, default: 0 },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
  },
  { timestamps: true, collection: "channels" }
);

channelSchema.index({ serverId: 1, position: 1 });
channelSchema.index({ serverId: 1, name: 1 }, { unique: true });

export const Channel: Model<IChannel> = mongoose.model<IChannel>("Channel", channelSchema);
