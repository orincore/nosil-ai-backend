import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { retrieve } from "@/rag/retrieval/retrieve";

/**
 * RAG over company policy only — shipping zones, payment terms, quote
 * validity, escalation rules, certifications philosophy. Never pricing
 * math or live numbers; those come from checkInventory / the (future)
 * quotation engine, never from retrieved text.
 */
export const searchSalesSOPTool = tool(
  async ({ query }: { query: string }) => {
    const chunks = await retrieve(query, { sourceType: "sales_sop", limit: 3 });

    if (chunks.length === 0) {
      return JSON.stringify({
        found: false,
        message: "No matching policy information found.",
      });
    }

    return JSON.stringify({
      found: true,
      sections: chunks.map((c) => ({ title: c.title, content: c.content })),
    });
  },
  {
    name: "searchSalesSOP",
    description:
      "Search company sales policy: shipping zones and cost rules, payment terms, quotation validity period, inventory reservation policy, escalation rules, certification/documentation policy. Use this for 'how does X work' / policy questions. NEVER use it for current price or stock — that's checkInventory.",
    schema: z.object({
      query: z.string().describe("What policy question to look up, e.g. 'shipping cost', 'quote validity', 'escalation to human agent'"),
    }),
  },
);
