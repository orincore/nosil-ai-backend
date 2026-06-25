import { AIMessage, type BaseMessage, HumanMessage } from "@langchain/core/messages";
import { agentGraph } from "@/agent/graph";
import {
  cannedReplyFor,
  extractFeedbackForTurn,
  extractOrderForTurn,
  extractQuoteForTurn,
  extractText,
  extractTrackingForTurn,
  splitIntoTurns,
  stripMarkdown,
} from "@/modules/chat/chat.service";
import {
  listSessionsByEmail,
  sessionBelongsToEmail,
  type ChatSessionSummary,
} from "@/modules/chat/chatSessions.service";
import type { ConversationHistoryMessage } from "@/modules/conversationHistory/conversationHistory.types";
import { AppError } from "@/utils/AppError";
import { signHistoryToken } from "@/utils/jwt";
import { logger } from "@/utils/logger";

/** Dummy OTP gateway — no real email is sent (this is a prototype). The
 * "OTP" is always 123456, mirroring the explicit success/failure pattern
 * already used for the dummy payment gateway rather than anything
 * random or LLM-decided. */
const DUMMY_OTP = "123456";

export async function requestOtp(email: string): Promise<void> {
  // No-op in this prototype — would call a real email provider here.
  // Logged so it's visible during development/demo that a request happened.
  logger.info({ email }, "Dummy OTP requested for conversation history lookup");
}

export function verifyOtp(email: string, otp: string): string {
  if (otp !== DUMMY_OTP) {
    throw new AppError("Incorrect OTP. For this demo, use 123456.", 401);
  }
  return signHistoryToken(email.toLowerCase().trim());
}

export async function listSessions(email: string): Promise<ChatSessionSummary[]> {
  return listSessionsByEmail(email);
}

export async function getSessionHistory(
  sessionId: string,
  email: string,
): Promise<ConversationHistoryMessage[]> {
  const owns = await sessionBelongsToEmail(sessionId, email);
  if (!owns) {
    throw new AppError("No conversation found with that id for this email.", 404);
  }

  const snapshot = await agentGraph.getState({ configurable: { thread_id: sessionId } });
  const messages = (snapshot.values?.messages as BaseMessage[] | undefined) ?? [];

  // Walk turn by turn (one HumanMessage + everything the agent did after
  // it) and apply the exact same canned-reply override runChat() applies
  // live — the checkpointer persists the model's raw, sometimes-verbose
  // text regardless of what was actually shown to the customer at the
  // time, so replaying it untouched would surface that verbosity here.
  const transcript: ConversationHistoryMessage[] = [];
  for (const turn of splitIntoTurns(messages)) {
    const human = turn[0];
    if (human instanceof HumanMessage) {
      const text = extractText(human.content).trim();
      if (text) transcript.push({ role: "user", text });
    }

    const canned = cannedReplyFor(
      extractQuoteForTurn(turn),
      extractOrderForTurn(turn),
      extractTrackingForTurn(turn),
      extractFeedbackForTurn(turn),
    );
    const finalAI = turn.filter((m): m is AIMessage => m instanceof AIMessage).pop();
    const text = canned ?? (finalAI ? stripMarkdown(extractText(finalAI.content)).trim() : "");
    if (text) transcript.push({ role: "assistant", text });
  }

  return transcript;
}
