import { AIMessage, type BaseMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { agentGraph } from "@/agent/graph";
import { AppError } from "@/utils/AppError";
import { tagSessionEmail, touchSession } from "@/modules/chat/chatSessions.service";
import type { ChatMaterialCard } from "@/modules/chat/chat.types";
import type { FeedbackRecord } from "@/modules/feedback/feedback.types";
import { getOrderByTrackingNumber } from "@/modules/orders/orders.service";
import type { OrderRecord } from "@/modules/orders/orders.types";
import type { QuoteRecord } from "@/modules/quotation/quotation.types";
import { logger } from "@/utils/logger";

/** Format is fixed at generation time (ORN- + 10 digits) — see migration 0008. */
const BARE_TRACKING_NUMBER = /^ORN-\d{10}$/i;

export function extractText(content: AIMessage["content"]): string {
  if (typeof content === "string") return content;
  return content
    .map((part) => (typeof part === "string" ? part : "text" in part ? part.text : ""))
    .join("");
}

/**
 * Prompt instructions alone don't reliably stop the model from echoing
 * markdown it picked up from retrieved SOP/doc content (tables, bullet
 * lists) — verified this empirically, two rounds of stronger prompt
 * wording still didn't fully stop it. This is the guaranteed backstop:
 * the chat surface renders plain text only, so strip markdown syntax
 * server-side regardless of what the model outputs.
 */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, "$1")
    .replace(/(?<!\w)_(.+?)_(?!\w)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "");
}

interface CheckInventoryToolPayload {
  found: boolean;
  materials?: ChatMaterialCard[];
}

interface GenerateQuoteToolPayload {
  success: boolean;
  quote?: QuoteRecord;
}

interface CreateOrderToolPayload {
  success: boolean;
  order?: OrderRecord;
}

interface TrackOrderToolPayload {
  found: boolean;
  order?: OrderRecord;
}

interface SubmitFeedbackToolPayload {
  success: boolean;
  feedback?: FeedbackRecord;
}

interface RequestConversationHistoryToolPayload {
  triggerHistoryLookup: boolean;
}

interface RequestLeadDetailsToolPayload {
  triggerLeadForm: boolean;
}

interface RequestOrderDetailsUpdateToolPayload {
  triggerOrderDetailsUpdateForm: boolean;
}

/**
 * The reply text alone loses the structured catalog data the model saw —
 * the frontend needs the same materials checkInventory returned, to render
 * them as selectable cards rather than re-parsing prose.
 */
function extractMaterialCards(messages: BaseMessage[]): ChatMaterialCard[] {
  const byId = new Map<string, ChatMaterialCard>();

  for (const message of messages) {
    if (!(message instanceof ToolMessage) || message.name !== "checkInventory") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as CheckInventoryToolPayload;
      for (const material of payload.materials ?? []) {
        byId.set(material.id, material);
      }
    } catch {
      // Malformed tool output shouldn't break the chat response — just skip cards this turn.
    }
  }

  return [...byId.values()];
}

/** Same idea as material cards — the frontend renders the full itemized breakdown as a card. */
function extractQuote(messages: BaseMessage[]): QuoteRecord | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || !(message instanceof ToolMessage) || message.name !== "generateQuote") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as GenerateQuoteToolPayload;
      if (payload.success && payload.quote) return payload.quote;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return null;
}

/** Same idea as quotes/material cards — the frontend renders a confirmation card. */
function extractOrder(messages: BaseMessage[]): OrderRecord | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || !(message instanceof ToolMessage) || message.name !== "createOrder") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as CreateOrderToolPayload;
      if (payload.success && payload.order) return payload.order;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return null;
}

/** Same idea again — the frontend renders the status + history as a card. */
function extractTracking(messages: BaseMessage[]): OrderRecord | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || !(message instanceof ToolMessage) || message.name !== "trackOrder") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as TrackOrderToolPayload;
      if (payload.found && payload.order) return payload.order;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return null;
}

/** Same idea once more — the frontend renders a small confirmation card. */
function extractFeedback(messages: BaseMessage[]): FeedbackRecord | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || !(message instanceof ToolMessage) || message.name !== "submitFeedback") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as SubmitFeedbackToolPayload;
      if (payload.success && payload.feedback) return payload.feedback;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return null;
}

/**
 * The model is told to reply with exactly one short sentence whenever a
 * card carries the real numbers, but it doesn't reliably comply — caught
 * it writing the whole breakdown as a single run-on sentence with no
 * early period, which slips straight past a naive "first sentence" cut.
 * Since the card always carries the actual data anyway, there's no reason
 * to trust the model's wording here at all: use a fixed canned line
 * instead. Exported so conversation-history playback can apply the exact
 * same override — the checkpointer persists the model's raw (verbose)
 * text regardless of what the live response sends, so without this,
 * replaying history would show the old verbose style forever.
 */
export function cannedReplyFor(
  quote: QuoteRecord | null,
  order: OrderRecord | null,
  tracking: OrderRecord | null,
  feedback: FeedbackRecord | null,
): string | null {
  if (quote) return "Here's your quote:";
  if (order) return "Your order is created — please complete payment below:";
  if (tracking) return "Here's your order status:";
  if (feedback) return "Thanks, I've noted that.";
  return null;
}

/**
 * Splits a full message list into per-turn segments (one HumanMessage plus
 * everything the agent did in response, up to but not including the next
 * HumanMessage) — lets history playback apply cannedReplyFor() per turn
 * the same way runChat() applies it per request.
 */
export function splitIntoTurns(messages: BaseMessage[]): BaseMessage[][] {
  const turns: BaseMessage[][] = [];
  for (const message of messages) {
    if (message instanceof HumanMessage) {
      turns.push([message]);
    } else if (turns.length > 0) {
      turns[turns.length - 1]!.push(message);
    }
  }
  return turns;
}

export function extractQuoteForTurn(turn: BaseMessage[]): QuoteRecord | null {
  return extractQuote(turn);
}
export function extractOrderForTurn(turn: BaseMessage[]): OrderRecord | null {
  return extractOrder(turn);
}
export function extractTrackingForTurn(turn: BaseMessage[]): OrderRecord | null {
  return extractTracking(turn);
}
export function extractFeedbackForTurn(turn: BaseMessage[]): FeedbackRecord | null {
  return extractFeedback(turn);
}

/** Same idea once more — signals the frontend to render the history lookup panel. */
function extractHistoryTrigger(messages: BaseMessage[]): boolean {
  for (const message of messages) {
    if (!(message instanceof ToolMessage) || message.name !== "requestConversationHistory") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as RequestConversationHistoryToolPayload;
      if (payload.triggerHistoryLookup) return true;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return false;
}

/** Same idea once more — signals the frontend to render the contact/delivery lead form. */
function extractLeadFormTrigger(messages: BaseMessage[]): boolean {
  for (const message of messages) {
    if (!(message instanceof ToolMessage) || message.name !== "requestLeadDetails") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as RequestLeadDetailsToolPayload;
      if (payload.triggerLeadForm) return true;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return false;
}

/** Same idea once more — signals the frontend to render the order details-update panel. */
function extractOrderDetailsUpdateFormTrigger(messages: BaseMessage[]): boolean {
  for (const message of messages) {
    if (!(message instanceof ToolMessage) || message.name !== "requestOrderDetailsUpdate") continue;
    if (typeof message.content !== "string") continue;

    try {
      const payload = JSON.parse(message.content) as RequestOrderDetailsUpdateToolPayload;
      if (payload.triggerOrderDetailsUpdateForm) return true;
    } catch {
      // Malformed tool output shouldn't break the chat response.
    }
  }
  return false;
}

export async function runChat(
  sessionId: string,
  message: string,
): Promise<{
  reply: string;
  materials: ChatMaterialCard[];
  quote: QuoteRecord | null;
  order: OrderRecord | null;
  tracking: OrderRecord | null;
  feedback: FeedbackRecord | null;
  openHistoryLookup: boolean;
  requestLeadDetails: boolean;
  requestOrderDetailsUpdate: boolean;
}> {
  // Bare tracking number typed alone (no other words) — answer directly
  // from the live DB, skipping the LLM round-trip entirely. Faster, no
  // OpenAI cost, and can't be derailed by a prompt-compliance slip.
  const trimmed = message.trim();
  if (BARE_TRACKING_NUMBER.test(trimmed)) {
    try {
      const order = await getOrderByTrackingNumber(trimmed.toUpperCase());
      return {
        reply: "Here's your order status:",
        materials: [],
        quote: null,
        order: null,
        tracking: order,
        feedback: null,
        openHistoryLookup: false,
        requestLeadDetails: false,
        requestOrderDetailsUpdate: false,
      };
    } catch {
      return {
        reply: "No order found with that tracking number — please double-check it.",
        materials: [],
        quote: null,
        order: null,
        tracking: null,
        feedback: null,
        openHistoryLookup: false,
        requestLeadDetails: false,
        requestOrderDetailsUpdate: false,
      };
    }
  }

  const config = { configurable: { thread_id: sessionId } };

  // The checkpointer accumulates every message ever sent on this thread, so
  // we need to know how many existed before this turn to scope card/quote/
  // order extraction to just what THIS turn produced — otherwise every
  // reply would re-attach every material card and quote ever seen in the
  // whole conversation.
  let previousMessageCount = 0;
  try {
    const snapshot = await agentGraph.getState(config);
    previousMessageCount = (snapshot.values?.messages as BaseMessage[] | undefined)?.length ?? 0;
  } catch {
    previousMessageCount = 0;
  }

  const result = await agentGraph.invoke({ messages: [new HumanMessage(message)] }, config);

  const last = result.messages[result.messages.length - 1];
  if (!last || !(last instanceof AIMessage)) {
    throw new AppError("Agent did not produce a reply", 500);
  }

  const newMessages = result.messages.slice(previousMessageCount);
  const quote = extractQuote(newMessages);
  const order = extractOrder(newMessages);
  const tracking = extractTracking(newMessages);
  const feedback = extractFeedback(newMessages);
  const openHistoryLookup = extractHistoryTrigger(newMessages);
  const requestLeadDetails = extractLeadFormTrigger(newMessages);
  const requestOrderDetailsUpdate = extractOrderDetailsUpdateFormTrigger(newMessages);

  const reply = cannedReplyFor(quote, order, tracking, feedback) ?? stripMarkdown(extractText(last.content));

  // Tag this session with the email captured at quote/order time, so it
  // becomes findable later via "view my previous conversations". Best-
  // effort: a failure here must never break the actual chat reply.
  try {
    const email = quote?.customerEmail ?? order?.customer.email ?? null;
    if (email) {
      const firstHuman = result.messages.find((m): m is HumanMessage => m instanceof HumanMessage);
      const title = firstHuman ? extractText(firstHuman.content).slice(0, 140) : null;
      await tagSessionEmail(sessionId, email, title);
    } else {
      await touchSession(sessionId);
    }
  } catch (err) {
    logger.warn({ err }, "Failed to tag/touch chat session — chat reply unaffected");
  }

  return {
    reply,
    materials: extractMaterialCards(newMessages),
    quote,
    order,
    tracking,
    feedback,
    openHistoryLookup,
    requestLeadDetails,
    requestOrderDetailsUpdate,
  };
}
