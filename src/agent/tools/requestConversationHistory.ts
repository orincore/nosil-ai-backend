import { tool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Intent-detection only — this tool does no lookup itself. It just signals
 * the frontend to render the inline email + dummy-OTP verification panel;
 * everything after that (OTP check, session list, transcript fetch) is
 * handled by dedicated REST endpoints the panel calls directly, never by
 * the LLM, so identity verification can never be talked around in chat.
 */
export const requestConversationHistoryTool = tool(
  async () => {
    return JSON.stringify({ triggerHistoryLookup: true });
  },
  {
    name: "requestConversationHistory",
    description:
      "Call this when the customer asks to view, find, resume, or check their previous conversation(s), chat history, or an earlier quote from a past visit (e.g. 'show me my previous conversation', 'I want to see my past chats', 'can I view my last quote'). Takes no input. After calling it, the customer is shown an inline email + OTP verification panel — do not ask for their email yourself, the panel collects it.",
    schema: z.object({}),
  },
);
