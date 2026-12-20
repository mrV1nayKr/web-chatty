import type { Response } from "express";
import { toPublicUser } from "../services/userService.js";
import type { AuthedRequest } from "../middleware/auth.js";

export async function me(req: AuthedRequest, res: Response) {
  res.json({ user: toPublicUser(req.userDoc!) });
}
