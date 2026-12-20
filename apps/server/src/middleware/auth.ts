import type { NextFunction, Request, Response } from "express";
import type { SupabaseAuthPayload } from "../utils/supabaseAuth.js";
import { verifySupabaseToken } from "../utils/supabaseAuth.js";
import { getOrCreateUser } from "../services/userService.js";
import { unauthorized } from "../utils/errors.js";
import type { IUser } from "../models/User.js";

export interface AuthedRequest extends Request {
  supabaseUser?: SupabaseAuthPayload;
  userDoc?: IUser;
}

function extractToken(req: AuthedRequest): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7);
  return null;
}

export async function protect(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (!token) throw unauthorized("Missing access token");
    const payload = await verifySupabaseToken(token);
    const user = await getOrCreateUser(payload);
    req.supabaseUser = payload;
    req.userDoc = user;
    next();
  } catch (err) {
    next(err);
  }
}
