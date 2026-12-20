import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { FriendRequestStatus } from "@chatty/shared";

export interface IFriendRequest extends Document {
  requesterId: Types.ObjectId;
  addresseeId: Types.ObjectId;
  status: FriendRequestStatus;
  createdAt: Date;
  updatedAt: Date;
}

const friendRequestSchema = new Schema<IFriendRequest>(
  {
    requesterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    addresseeId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending", required: true },
  },
  { timestamps: true, collection: "friend_requests" }
);

// At most one pending request per direction; rejected/accepted history may repeat.
friendRequestSchema.index(
  { requesterId: 1, addresseeId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
friendRequestSchema.index({ addresseeId: 1, status: 1 });

export const FriendRequest: Model<IFriendRequest> = mongoose.model<IFriendRequest>(
  "FriendRequest",
  friendRequestSchema
);
