import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../utils/errors.js";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof Error && err.name === "CastError") {
    return res.status(400).json({ error: "Invalid id" });
  }
  if ((err as { code?: number })?.code === 11000) {
    return res.status(409).json({ error: "A user with that email or username already exists" });
  }
  console.error("Unhandled error:", err);
  return res.status(500).json({ error: "Internal server error" });
}
