import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { submitFeedback } from "@/modules/feedback/feedback.service";
import { AppError } from "@/utils/AppError";

/**
 * Records why a customer rejected a quote/price (knowledge-base doc §9).
 * The model only relays the reason, an optional comment, and any
 * quoteId/materialId it already has from this conversation — the backend
 * resolves the actual material/quantity/total snapshot from the quote
 * itself, never from what the model claims.
 */
export const submitFeedbackTool = tool(
  async ({
    reason,
    comment,
    quoteId,
    materialId,
  }: {
    reason: "price_too_high" | "delivery_time" | "specification_mismatch" | "other";
    comment?: string;
    quoteId?: string;
    materialId?: string;
  }) => {
    try {
      const feedback = await submitFeedback({ reason, comment, quoteId, materialId });
      return JSON.stringify({ success: true, feedback });
    } catch (err) {
      if (err instanceof AppError) {
        return JSON.stringify({ success: false, message: err.message });
      }
      throw err;
    }
  },
  {
    name: "submitFeedback",
    description:
      "Record why a customer rejected a quote or decided not to proceed. reason must be exactly one of: price_too_high, delivery_time, specification_mismatch, other (if 'other', a comment is required explaining why). Pass quoteId if this rejection follows a generateQuote result in this conversation (preferred — links the feedback to exact pricing), or materialId if there was no formal quote yet. Call this as soon as the customer gives a reason for rejecting — don't wait or skip it.",
    schema: z.object({
      reason: z.enum(["price_too_high", "delivery_time", "specification_mismatch", "other"]),
      comment: z.string().optional().describe("Free-text detail, required if reason is 'other'"),
      quoteId: z.string().optional().describe("Quote id from a prior generateQuote result, if one exists"),
      materialId: z.string().optional().describe("Material id, if there's no quote yet"),
    }),
  },
);
