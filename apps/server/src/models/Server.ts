import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IServer extends Document {
  name: string;
  icon?: string | null;
  ownerId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const serverSchema = new Schema<IServer>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 64 },
    icon: { type: String, default: null },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true, collection: "servers" }
);

export const Server: Model<IServer> = mongoose.model<IServer>("Server", serverSchema);
