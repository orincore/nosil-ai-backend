import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { verifyAddress } from "@/modules/shipping/addressVerification.service";
import { AppError } from "@/utils/AppError";

/**
 * The ONLY way to determine a delivery zone — replaces asking the customer
 * to pick Zone A/B/C themselves. Confirms the pincode is real and matches
 * the city (India Post data, not freeform text) before resolving zone +
 * nearest warehouse deterministically (zoneResolver.ts). Never guessed by
 * the LLM.
 */
export const verifyDeliveryAddressTool = tool(
  async ({ addressLine, city, pincode }: { addressLine: string; city: string; pincode: string }) => {
    try {
      const verified = await verifyAddress(addressLine, city, pincode);
      return JSON.stringify({ valid: true, address: verified });
    } catch (err) {
      if (err instanceof AppError) {
        return JSON.stringify({ valid: false, message: err.message });
      }
      throw err;
    }
  },
  {
    name: "verifyDeliveryAddress",
    description:
      "Verifies a customer's delivery address (street/area line, city, and 6-digit pincode) is real and automatically determines the delivery zone and nearest dispatch warehouse from it. Call this once you have the customer's complete address, before generateQuote — never ask the customer to pick a zone (A/B/C) themselves, that is fully automatic now. If valid:false, relay the exact message and ask them to correct the address, then call this again — do not proceed to generateQuote until valid:true.",
    schema: z.object({
      addressLine: z.string().describe("Street/building/area line, e.g. 'Plot 14, MIDC Industrial Estate'"),
      city: z.string().describe("City or town name"),
      pincode: z.string().describe("Exact 6-digit Indian postal pincode"),
    }),
  },
);
