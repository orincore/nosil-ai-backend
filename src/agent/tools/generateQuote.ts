import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { findReusableQuote, generateQuote } from "@/modules/quotation/quotation.service";
import { MoqViolationError } from "@/modules/quotation/pricingEngine";
import type { VerifiedAddress } from "@/modules/shipping/shipping.types";
import { AppError } from "@/utils/AppError";

/**
 * The only tool that produces a price total. All math happens in
 * pricingEngine.ts (pure, unit-tested) — this tool just validates inputs,
 * calls it, persists the result, and hands back structured data for the
 * LLM to narrate and the frontend to render as a card. The LLM never
 * computes any of these numbers itself, and never picks the delivery zone
 * itself either — deliveryAddress must come from a prior
 * verifyDeliveryAddress result.
 */
export const generateQuoteTool = tool(
  async (
    {
      items,
      deliveryAddress,
      email,
      name,
      phone,
      confirmExisting,
      forceNew,
    }: {
      items: { materialId: string; quantity: number }[];
      deliveryAddress: VerifiedAddress;
      email: string;
      name: string;
      phone: string;
      confirmExisting?: boolean;
      forceNew?: boolean;
    },
    config,
  ) => {
    const sessionId = config?.configurable?.thread_id as string | undefined;

    try {
      // Reuse-check only applies to a single-material request — multi-item
      // quote combinations are treated as new every time, scope kept narrow
      // on purpose.
      if (items.length === 1 && !forceNew) {
        const existing = await findReusableQuote(email, items[0]!.materialId);
        if (existing) {
          if (confirmExisting) {
            return JSON.stringify({ success: true, quote: existing, reused: true });
          }
          return JSON.stringify({
            success: false,
            existingQuote: existing,
            message: "An active quote already exists for this product under this email.",
          });
        }
      }

      const quote = await generateQuote(items, deliveryAddress, email, name, phone, sessionId);
      return JSON.stringify({ success: true, quote });
    } catch (err) {
      if (err instanceof MoqViolationError || err instanceof AppError) {
        return JSON.stringify({ success: false, message: err.message });
      }
      throw err;
    }
  },
  {
    name: "generateQuote",
    description:
      "Generate a priced quotation for one or more materials. Requires the exact materialId for each item (from a prior checkInventory result — never guess an id), a quantity, the customer's full name, email, and phone, and deliveryAddress — the exact object returned by a prior verifyDeliveryAddress result (never construct this yourself, never ask the customer to pick a zone). Name/email/phone/address are normally all collected together via the requestLeadDetails form, not asked one by one in chat. If the result has success:false with an existingQuote field, an open quote for this exact product and email already exists — do not generate a new one yet; ask the customer whether to continue with that one or get a fresh quote, then call this tool again with confirmExisting:true (to reuse it) or forceNew:true (to issue a new one). This is the ONLY way to produce a price total; you must never calculate one yourself.",
    schema: z.object({
      items: z
        .array(
          z.object({
            materialId: z.string().describe("Exact material id from a prior checkInventory result"),
            quantity: z.number().gt(0),
          }),
        )
        .min(1),
      deliveryAddress: z
        .object({
          addressLine: z.string(),
          city: z.string(),
          state: z.string(),
          pincode: z.string(),
          zone: z.enum(["A", "B", "C"]),
          nearestWarehouse: z.enum(["Mumbai", "Delhi"]),
        })
        .describe("The exact object from a prior verifyDeliveryAddress result — never construct this yourself"),
      email: z.string().describe("Customer's email address — required for every quote"),
      name: z.string().describe("Customer's full name — required for every quote"),
      phone: z.string().describe("Customer's phone number — required for every quote"),
      confirmExisting: z
        .boolean()
        .optional()
        .describe("Set true after the customer confirms they want to continue with a previously found open quote"),
      forceNew: z
        .boolean()
        .optional()
        .describe("Set true after the customer confirms they want a fresh quote instead of reusing an open one"),
    }),
  },
);
