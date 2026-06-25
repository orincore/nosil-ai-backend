import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getOrderByTrackingNumber } from "@/modules/orders/orders.service";
import { AppError } from "@/utils/AppError";

/**
 * Read-only, public — tracking status always comes live from the orders
 * table, never RAG, never memorized (knowledge-base doc §7).
 */
export const trackOrderTool = tool(
  async ({ trackingNumber }: { trackingNumber: string }) => {
    try {
      const order = await getOrderByTrackingNumber(trackingNumber.trim());
      return JSON.stringify({ found: true, order });
    } catch (err) {
      if (err instanceof AppError) {
        return JSON.stringify({ found: false, message: err.message });
      }
      throw err;
    }
  },
  {
    name: "trackOrder",
    description:
      "Look up the current status of an order by its exact tracking number (format ORN-XXXXXXXXXX). Always a live database read — never guess a status. If the customer doesn't have their tracking number handy, ask for it rather than guessing.",
    schema: z.object({
      trackingNumber: z.string().describe("The order's tracking number, e.g. ORN-0000000001"),
    }),
  },
);
