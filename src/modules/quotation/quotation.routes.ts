import { Router } from "express";
import { generateQuoteHandler, getQuoteHandler } from "@/modules/quotation/quotation.controller";

export const quotationRouter = Router();

// Public — customers don't need to be logged in to get a quote.
quotationRouter.post("/", generateQuoteHandler);
quotationRouter.get("/:id", getQuoteHandler);
