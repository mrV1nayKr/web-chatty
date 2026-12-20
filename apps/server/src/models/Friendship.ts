import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IFriendship extends Document {
  userA: Types.ObjectId; // canonical: smaller id
  userB: Types.ObjectId; // canonical: larger id
  createdAt: Date;
  updatedAt: Date;
}

const friendshipSchema = new Schema<IFriendship>(
  {
    userA: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userB: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "friendships" }
);

friendshipSchema.index({ userA: 1, userB: 1 }, { unique: true });
friendshipSchema.index({ userB: 1 });

/** Canonical ordering so each pair has exactly one representation. */
export function friendshipPair(a: string, b: string): { userA: Types.ObjectId; userB: Types.ObjectId } {
  const [x, y] = [a, b].sort();
  return {
    userA: new mongoose.Types.ObjectId(x),
    userB: new mongoose.Types.ObjectId(y),
  };
}

export const Friendship: Model<IFriendship> = mongoose.model<IFriendship>(
  "Friendship",
  friendshipSchema
);
