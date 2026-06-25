import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { searchMaterials } from "@/modules/materials/materials.service";

/**
 * The agent's only window into stock/pricing — always a live DB read, never
 * RAG, never memorized by the LLM. See knowledge-base doc §2/§6.
 */
export const checkInventoryTool = tool(
  async ({ query }: { query?: string }) => {
    const isBrowseAll = !query?.trim();
    const matches = await searchMaterials(query, isBrowseAll ? 20 : 5);

    if (matches.length === 0) {
      return JSON.stringify({
        found: false,
        message: isBrowseAll
          ? "The catalog is currently empty."
          : `No catalog material matches "${query}". Do not guess a substitute — tell the customer this material isn't in the catalog.`,
      });
    }

    return JSON.stringify({
      found: true,
      materials: matches.map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        gradeCode: m.gradeCode,
        unit: m.unit,
        unitPrice: m.unitPrice,
        gstRatePercent: m.gstRatePercent,
        minOrderQty: m.minOrderQty,
        availableStock: m.availableStock,
        lowStockThreshold: m.lowStockThreshold,
      })),
    });
  },
  {
    name: "checkInventory",
    description:
      "Look up live stock, pricing, and order constraints for materials in the catalog. Pass a name, grade code, or category to search for a specific match (e.g. 'CBS', 'TDQ antioxidant', 'accelerators'). Omit the query entirely to browse/list the full catalog — use this when the customer asks a general question like 'what do you have' or 'what's available' instead of asking them to name something first. Always call this before answering any question about availability or price — never answer from memory.",
    schema: z.object({
      query: z
        .string()
        .optional()
        .describe("Material name, grade code, or category to search for. Omit to list everything."),
    }),
  },
);
