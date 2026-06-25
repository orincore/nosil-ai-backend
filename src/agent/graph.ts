import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatOpenAI } from "@langchain/openai";
import { pool } from "@/config/db";
import { env } from "@/config/env";
import { SYSTEM_PROMPT } from "@/agent/prompts/systemPrompt";
import { checkInventoryTool } from "@/agent/tools/checkInventory";
import { createOrderTool } from "@/agent/tools/createOrder";
import { generateQuoteTool } from "@/agent/tools/generateQuote";
import { requestConversationHistoryTool } from "@/agent/tools/requestConversationHistory";
import { requestLeadDetailsTool } from "@/agent/tools/requestLeadDetails";
import { requestOrderDetailsUpdateTool } from "@/agent/tools/requestOrderDetailsUpdate";
import { searchMaterialDocsTool } from "@/agent/tools/searchMaterialDocs";
import { searchSalesSOPTool } from "@/agent/tools/searchSalesSOP";
import { submitFeedbackTool } from "@/agent/tools/submitFeedback";
import { trackOrderTool } from "@/agent/tools/trackOrder";
import { verifyDeliveryAddressTool } from "@/agent/tools/verifyDeliveryAddress";

const tools = [
  checkInventoryTool,
  searchMaterialDocsTool,
  searchSalesSOPTool,
  requestLeadDetailsTool,
  verifyDeliveryAddressTool,
  generateQuoteTool,
  createOrderTool,
  trackOrderTool,
  requestOrderDetailsUpdateTool,
  submitFeedbackTool,
  requestConversationHistoryTool,
];
const toolNode = new ToolNode(tools);

const model = new ChatOpenAI({
  model: env.OPENAI_MODEL,
  apiKey: env.OPENAI_API_KEY,
  temperature: 0,
}).bindTools(tools);

async function agentNode(
  state: typeof MessagesAnnotation.State,
): Promise<Partial<typeof MessagesAnnotation.State>> {
  const response = await model.invoke([new SystemMessage(SYSTEM_PROMPT), ...state.messages]);
  return { messages: [response] };
}

function routeAfterAgent(state: typeof MessagesAnnotation.State): "tools" | typeof END {
  const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
  if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
    return "tools";
  }
  return END;
}

/**
 * Persists conversation + tool-call state per session (thread_id) in
 * Postgres. Without this, each request would only see plain-text
 * role/content history reconstructed from scratch — the model would never
 * actually see a prior tool result's structured data (e.g. a quote's real
 * id), only whatever text it wrote about it. That breaks anything
 * multi-turn that depends on a specific id, like quote -> order.
 */
// Reuses our already-SSL-configured pool rather than fromConnString(),
// which would open a second pool without our Supabase SSL settings.
export const checkpointer = new PostgresSaver(pool);

export const agentGraph = new StateGraph(MessagesAnnotation)
  .addNode("agent", agentNode)
  .addNode("tools", toolNode)
  .addEdge(START, "agent")
  .addConditionalEdges("agent", routeAfterAgent, ["tools", END])
  .addEdge("tools", "agent")
  .compile({ checkpointer });
