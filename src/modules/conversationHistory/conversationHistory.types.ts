export interface ConversationHistorySummary {
  sessionId: string;
  title: string | null;
  startedAt: string;
  lastMessageAt: string;
}

export interface ConversationHistoryMessage {
  role: "user" | "assistant";
  text: string;
}
