import { Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { analyzeLimiter, apiLimiter, publicFormLimiter } from "../../middlewares/rateLimit";
import { validate } from "../../middlewares/validate";
import * as controller from "./lead.controller";
import {
  createLeadSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  publicLeadSchema,
  updateLeadSchema,
} from "./lead.schema";

/** Dashboard API, login required */
export const leadRouter = Router();

leadRouter.use(requireAuth, apiLimiter);

leadRouter.get("/", validate({ query: listLeadsQuerySchema }), controller.list);
leadRouter.get("/stats", controller.stats);
leadRouter.post("/", validate({ body: createLeadSchema }), controller.create);
leadRouter.get("/:id", validate({ params: leadIdParamSchema }), controller.getOne);
leadRouter.patch("/:id", validate({ params: leadIdParamSchema, body: updateLeadSchema }), controller.update);
leadRouter.delete("/:id", validate({ params: leadIdParamSchema }), controller.remove);
leadRouter.post("/:id/analyze", analyzeLimiter, validate({ params: leadIdParamSchema }), controller.reanalyze);

/** Website contact form, no login, heavily rate limited */
export const publicLeadRouter = Router();

publicLeadRouter.post("/leads", publicFormLimiter, validate({ body: publicLeadSchema }), controller.submitPublic);
