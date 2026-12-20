import { Router } from "express";
import * as userController from "../controllers/userController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const userRouter = Router();

userRouter.get("/search", protect, asyncHandler(userController.searchUsers));
userRouter.get("/blocked", protect, asyncHandler(userController.listBlocked));
userRouter.post("/block/:userId", protect, asyncHandler(userController.blockUser));
userRouter.delete("/block/:userId", protect, asyncHandler(userController.unblockUser));
userRouter.get("/invite", protect, asyncHandler(userController.getMyInvite));
userRouter.get("/invite/:code", protect, asyncHandler(userController.getUserByInvite));
userRouter.get("/:id", asyncHandler(userController.getUser));
