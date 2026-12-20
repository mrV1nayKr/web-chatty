import { Router } from "express";
import * as serversController from "../controllers/serversController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const serversRouter = Router();

serversRouter.use(protect);

serversRouter.get("/", asyncHandler(serversController.listServers));
serversRouter.post("/", asyncHandler(serversController.createServer));
serversRouter.post("/join", asyncHandler(serversController.joinServer));
serversRouter.get("/:id", asyncHandler(serversController.getServer));
serversRouter.post("/:id/channels", asyncHandler(serversController.createChannel));
serversRouter.delete("/:id/channels/:channelId", asyncHandler(serversController.deleteChannel));
serversRouter.post("/:id/leave", asyncHandler(serversController.leaveServer));
