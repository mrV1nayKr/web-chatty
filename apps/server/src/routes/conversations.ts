import { Router } from "express";
import * as convoController from "../controllers/conversationController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const conversationRouter = Router();

conversationRouter.use(protect);

conversationRouter.get("/", asyncHandler(convoController.listConversations));
conversationRouter.post("/", asyncHandler(convoController.openDm));
conversationRouter.post("/dm", asyncHandler(convoController.openDm));
conversationRouter.get("/:id/messages", asyncHandler(convoController.listMessages));
