import { Router } from "express";
import * as groupController from "../controllers/groupController.js";
import {
  createGroupSchema,
  updateGroupSchema,
  addMembersSchema,
  setAdminSchema,
  transferSchema,
} from "../controllers/groupController.js";
import { protect } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const groupsRouter = Router();

groupsRouter.use(protect);

groupsRouter.post("/", validateBody(createGroupSchema), asyncHandler(groupController.createGroup));
groupsRouter.get("/:id", asyncHandler(groupController.getGroup));
groupsRouter.patch("/:id", validateBody(updateGroupSchema), asyncHandler(groupController.updateGroup));
groupsRouter.post("/:id/members", validateBody(addMembersSchema), asyncHandler(groupController.addMembers));
groupsRouter.delete("/:id/members/:userId", asyncHandler(groupController.removeMember));
groupsRouter.post("/:id/leave", asyncHandler(groupController.leaveGroup));
groupsRouter.post("/:id/admins/:userId", validateBody(setAdminSchema), asyncHandler(groupController.setAdmin));
groupsRouter.post("/:id/transfer", validateBody(transferSchema), asyncHandler(groupController.transferOwnership));
