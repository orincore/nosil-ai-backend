import { Router } from "express";
import { requireAuth } from "@/middleware/requireAuth";
import { listLeadsHandler, updateLeadHandler } from "@/modules/leads/leads.controller";

export const leadsRouter = Router();

// Admin-only — quotes that went quiet with no order placed, so the sales
// team can follow up and try to retain the customer.
leadsRouter.get("/", requireAuth, listLeadsHandler);
leadsRouter.patch("/:id", requireAuth, updateLeadHandler);
