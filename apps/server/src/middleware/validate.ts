import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodSchema } from "zod";
import { badRequest } from "../utils/errors.js";

export function validateBody(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(badRequest(err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")));
      } else {
        next(err);
      }
    }
  };
}
