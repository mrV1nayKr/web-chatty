import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { UserStatus } from "@chatty/shared";

export interface IUser extends Document {
  supabaseId?: string;
  username: string;
  email: string;
  passwordHash?: string;
  avatar?: string | null;
  inviteCode?: string | null;
  status: UserStatus;
  lastSeen?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 3,
      maxlength: 32,
      match: /^[a-zA-Z0-9_.-]+$/,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    supabaseId: { type: String, unique: true, sparse: true, index: true },
    inviteCode: { type: String, unique: true, sparse: true },
    passwordHash: { type: String, select: false },
    avatar: { type: String, default: null },
    status: {
      type: String,
      enum: ["online", "idle", "dnd", "offline"],
      default: "offline",
    },
    lastSeen: { type: Date, default: null },
  },
  { timestamps: true, collection: "users" }
);

export const User: Model<IUser> = mongoose.model<IUser>("User", userSchema);
