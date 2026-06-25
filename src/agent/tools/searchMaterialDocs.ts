import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { retrieve } from "@/rag/retrieval/retrieve";

/**
 * RAG over material descriptions/specs/certifications. Complements
 * checkInventory (price/stock) — use this for "what is it", "what's it
 * used for", "what certifications does it have" questions.
 */
export const searchMaterialDocsTool = tool(
  async ({ query }: { query: string }) => {
    const chunks = await retrieve(query, { sourceType: "material_doc", limit: 3 });

    if (chunks.length === 0) {
      return JSON.stringify({
        found: false,
        message: "No matching material documentation found.",
      });
    }

    return JSON.stringify({
      found: true,
      documents: chunks.map((c) => ({ material: c.title, content: c.content })),
    });
  },
  {
    name: "searchMaterialDocs",
    description:
      "Search material descriptions, applications, and certifications (NOT price or stock — use checkInventory for that). Use this for questions like 'what is CBS used for', 'what certifications does TDQ have', 'tell me more about this grade'.",
    schema: z.object({
      query: z.string().describe("Material name/grade or topic to look up documentation for"),
    }),
  },
);
