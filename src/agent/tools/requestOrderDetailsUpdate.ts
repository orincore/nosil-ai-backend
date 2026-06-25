import { tool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Intent-detection only — exactly like requestConversationHistory. Takes
 * no input and changes nothing itself; it signals the frontend to show a
 * verified, OTP-gated panel for changing contact details (name, email,
 * phone) and/or the delivery address on an order the customer has
 * ALREADY placed. Identity verification (tracking number + email + dummy
 * OTP) and the actual changes both happen entirely inside that panel via
 * dedicated REST endpoints — never through chat, and never through a
 * tool the LLM can call directly. That's deliberate: it stops anyone who
 * merely knows or guesses a tracking number from changing someone else's
 * order by asking the assistant nicely. One tool covers both contact and
 * address changes since they need identical proof of ownership — there
 * is no separate path for "just the name/email/phone."
 */
export const requestOrderDetailsUpdateTool = tool(
  async () => {
    return JSON.stringify({ triggerOrderDetailsUpdateForm: true });
  },
  {
    name: "requestOrderDetailsUpdate",
    description:
      "Call this when the customer wants to change contact details (name, email, phone) and/or the delivery address for an order they've ALREADY placed (not a quote still being built — for that, requestLeadDetails/verifyDeliveryAddress handle it instead, do not use this tool). Takes no input and changes nothing itself. After calling it, the customer is shown a verified panel that asks for their tracking number, email, and a one-time code, then whichever details they want to change — entirely outside this conversation. You never see the new details, never see whether it succeeded, and never claim anything was updated; just call this once and let the panel handle everything.",
    schema: z.object({}),
  },
);
