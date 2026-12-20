import { Router } from "express";
import { env } from "../config/env.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const callsRouter = Router();

// Returns ICE servers for RTCPeerConnection. STUN is always included;
// TURN credentials come from server env vars and are only exposed to
// authenticated users (never bundled into the client build).
callsRouter.get(
  "/ice-servers",
  protect,
  asyncHandler(async (_req, res) => {
    const iceServers: { urls: string[]; username?: string; credential?: string }[] = [
      { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    ];
    if (env.turnUrls.length && env.turnUsername && env.turnCredential) {
      iceServers.push({
        urls: env.turnUrls,
        username: env.turnUsername,
        credential: env.turnCredential,
      });
    }
    res.json({ iceServers });
  })
);
