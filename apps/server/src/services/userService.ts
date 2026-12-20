import mongoose from "mongoose";
import type { PublicUser } from "@chatty/shared";
import { User, type IUser } from "../models/User.js";
import type { SupabaseAuthPayload } from "../utils/supabaseAuth.js";

export function toPublicUser(user: IUser): PublicUser {
  return {
    id: user._id.toString(),
    username: user.username,
    avatar: user.avatar ?? null,
    status: user.status,
    lastSeen: user.lastSeen?.toISOString(),
  };
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "")
    .replace(/^\.+/, "")
    .slice(0, 32);
  return cleaned.length >= 3 ? cleaned : `user${Math.random().toString(36).slice(2, 8)}`;
}

async function uniqueUsername(base: string): Promise<string> {
  let candidate = base;
  for (let i = 0; i < 10; i++) {
    const exists = await User.exists({ username: candidate });
    if (!exists) return candidate;
    candidate = `${base}${Math.random().toString(36).slice(2, 6)}`;
  }
  return `${base}${Date.now().toString(36)}`;
}

/**
 * Find the Mongo user for a verified Supabase token, provisioning one on
 * first login (JIT provisioning). Identity is keyed by `supabaseId`.
 */
export async function getOrCreateUser(payload: SupabaseAuthPayload): Promise<IUser> {
  const existing = await User.findOne({ supabaseId: payload.sub });
  if (existing) {
    // keep profile fields in sync with Supabase metadata
    const meta = payload.user_metadata ?? {};
    const updates: Partial<IUser> = {};
    if (meta.avatar_url && existing.avatar !== meta.avatar_url) updates.avatar = meta.avatar_url;
    if (Object.keys(updates).length) {
      Object.assign(existing, updates);
      await existing.save();
    }
    return existing;
  }

  const meta = payload.user_metadata ?? {};
  const email = (payload.email ?? `${payload.sub}@users.supabase`).toLowerCase();
  const base = sanitizeUsername(
    String(meta.username ?? meta.full_name ?? meta.name ?? email.split("@")[0] ?? "user")
  );
  const username = await uniqueUsername(base);

  try {
    return await User.create({
      supabaseId: payload.sub,
      username,
      email,
      avatar: meta.avatar_url ?? null,
    });
  } catch (err) {
    // concurrent first-login race: another request created the user
    if ((err as { code?: number })?.code === 11000) {
      const dup = await User.findOne({ supabaseId: payload.sub });
      if (dup) return dup;
    }
    throw err;
  }
}
