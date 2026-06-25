import { tool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Intent-detection only — this tool does no lookup itself, same pattern as
 * requestConversationHistory. It signals the frontend to render an inline
 * contact + delivery form (name, email, phone, address line, city,
 * pincode) instead of the agent asking for those fields one by one in
 * chat. The customer's submission comes back as a normal chat message —
 * the agent still calls verifyDeliveryAddress and generateQuote itself
 * once it has that message.
 */
export const requestLeadDetailsTool = tool(
  async () => {
    return JSON.stringify({ triggerLeadForm: true });
  },
  {
    name: "requestLeadDetails",
    description:
      "Call this once the customer has told you which material(s) and quantity they want and you're ready to move toward a quote, but you don't yet have their full name, email, phone, and delivery address. Takes no input. After calling it, the customer is shown an inline form with all of those fields — do not ask for name, email, phone, or address yourself in chat text; let the form collect them. Their submission arrives back as a normal message for you to read and act on (verifyDeliveryAddress, then generateQuote).",
    schema: z.object({}),
  },
);
