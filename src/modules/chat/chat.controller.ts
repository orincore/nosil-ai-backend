import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import { logger } from "@/utils/logger";
import type { ChatMaterialCard } from "@/modules/chat/chat.types";
import { runChat } from "@/modules/chat/chat.service";
import type { FeedbackRecord } from "@/modules/feedback/feedback.types";
import type { OrderRecord } from "@/modules/orders/orders.types";
import type { QuoteRecord } from "@/modules/quotation/quotation.types";

const chatRequestSchema = z.object({
  sessionId: z.string().min(1),
  message: z.string().min(1),
});

export async function chatHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("sessionId and a non-empty message are required", 400);
    }

    let reply: string;
    let materials: ChatMaterialCard[];
    let quote: QuoteRecord | null;
    let order: OrderRecord | null;
    let tracking: OrderRecord | null;
    let feedback: FeedbackRecord | null;
    let openHistoryLookup: boolean;
    let requestLeadDetails: boolean;
    let requestOrderDetailsUpdate: boolean;
    try {
      ({
        reply,
        materials,
        quote,
        order,
        tracking,
        feedback,
        openHistoryLookup,
        requestLeadDetails,
        requestOrderDetailsUpdate,
      } = await runChat(parsed.data.sessionId, parsed.data.message));
    } catch (err) {
      logger.error({ err }, "Agent run failed");
      throw new AppError("The AI assistant is temporarily unavailable. Please try again shortly.", 502);
    }

    res.status(200).json({
      sessionId: parsed.data.sessionId,
      reply,
      materials,
      quote,
      order,
      tracking,
      feedback,
      openHistoryLookup,
      requestLeadDetails,
      requestOrderDetailsUpdate,
    });
  } catch (err) {
    next(err);
  }
}
