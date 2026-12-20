import { Router } from "express";
import * as friendController from "../controllers/friendController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const friendsRouter = Router();

friendsRouter.use(protect);

friendsRouter.post("/request/:userId", asyncHandler(friendController.sendRequest));
friendsRouter.get("/requests", asyncHandler(friendController.listIncoming));
friendsRouter.get("/sent", asyncHandler(friendController.listOutgoing));
friendsRouter.post("/accept/:requestId", asyncHandler(friendController.acceptRequest));
friendsRouter.post("/reject/:requestId", asyncHandler(friendController.rejectRequest));
friendsRouter.delete("/request/:requestId", asyncHandler(friendController.cancelRequest));
friendsRouter.get("/", asyncHandler(friendController.listFriends));
friendsRouter.delete("/:userId", asyncHandler(friendController.removeFriend));
