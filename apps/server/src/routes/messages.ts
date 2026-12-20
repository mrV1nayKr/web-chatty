import { Router } from "express";
import * as messagesController from "../controllers/messagesController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const messagesRouter = Router();

messagesRouter.use(protect);

messagesRouter.get("/:conversationId", asyncHandler(messagesController.listMessages));
messagesRouter.post("/:conversationId", asyncHandler(messagesController.sendMessage));
