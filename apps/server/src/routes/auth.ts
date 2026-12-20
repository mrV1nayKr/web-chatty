import { Router } from "express";
import * as authController from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const authRouter = Router();

// Identity is managed by Supabase Auth; this endpoint maps the verified
// Supabase token to the provisioned Mongo user.
authRouter.get("/me", protect, asyncHandler(authController.me));
