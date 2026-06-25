import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { createOrder } from "@/modules/orders/orders.service";
import { AppError } from "@/utils/AppError";

/**
 * Converts a quote into an order with stock reserved and payment left
 * pending — a separate dummy payment gateway step (shown in the UI as a
 * card with simulate-success/simulate-failure buttons) finalizes it. Only
 * callable with a real quoteId from a prior generateQuote result, and only
 * once the customer has explicitly confirmed they want to proceed. Email
 * and delivery address are pulled from the quote itself (captured earlier,
 * at quote time) — never asked again here.
 */
export const createOrderTool = tool(
  async ({ quoteId }: { quoteId: string }) => {
    try {
      const order = await createOrder(quoteId);
      return JSON.stringify({ success: true, order });
    } catch (err) {
      if (err instanceof AppError) {
        return JSON.stringify({ success: false, message: err.message });
      }
      throw err;
    }
  },
  {
    name: "createOrder",
    description:
      "Convert an existing quote into an order with stock reserved and a tracking number — payment is left pending, finalized by a separate simulated payment step the customer completes in the UI. Requires the exact quoteId from a prior generateQuote result (never guess one) — name, email, phone, and delivery address are already on file from that quote, do not ask for them again. Only call this after the customer has explicitly confirmed they want to place the order — never call it just because pricing was discussed. It cannot be undone by calling it again.",
    schema: z.object({
      quoteId: z.string().describe("Exact quote id from a prior generateQuote result"),
    }),
  },
);
