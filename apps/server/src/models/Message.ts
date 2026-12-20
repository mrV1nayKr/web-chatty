import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { Attachment, MessageType } from "@chatty/shared";

export interface IReaction {
  emoji: string;
  userIds: Types.ObjectId[];
}

export interface IMessage extends Document {
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  content: string;
  messageType: MessageType;
  replyTo?: Types.ObjectId | null;
  reactions: IReaction[];
  attachments: Attachment[];
  isEdited: boolean;
  readBy: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const reactionSchema = new Schema<IReaction>(
  {
    emoji: { type: String, required: true },
    userIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    content: { type: String, trim: true, maxlength: 4000, default: "" },
    messageType: { type: String, enum: ["text", "image", "system"], default: "text" },
    replyTo: { type: Schema.Types.ObjectId, ref: "Message", default: null },
    reactions: { type: [reactionSchema], default: [] },
    attachments: {
      type: [
        {
          url: { type: String, required: true },
          name: { type: String, required: true },
          mimeType: { type: String, required: true },
          size: { type: Number, required: true },
          _id: false,
        },
      ],
      default: [],
    },
    isEdited: { type: Boolean, default: false },
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true, collection: "messages" }
);

messageSchema.index({ conversationId: 1, createdAt: -1 });

export const Message: Model<IMessage> = mongoose.model<IMessage>("Message", messageSchema);
