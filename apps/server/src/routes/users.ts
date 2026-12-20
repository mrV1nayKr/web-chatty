import { Router } from "express";
import * as userController from "../controllers/userController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const userRouter = Router();

userRouter.get("/search", protect, asyncHandler(userController.searchUsers));
userRouter.get("/:id", asyncHandler(userController.getUser));
