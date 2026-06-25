import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { getQuoteById } from "@/modules/quotation/quotation.service";
import { getMaterialById } from "@/modules/materials/materials.service";
import type { FeedbackReason, FeedbackRecord } from "@/modules/feedback/feedback.types";

export interface SubmitFeedbackInput {
  reason: FeedbackReason;
  comment?: string;
  quoteId?: string;
  materialId?: string;
}

interface FeedbackRow {
  id: string;
  reason: string;
  comment: string | null;
  quote_id: string | null;
  material_id: string | null;
  material_name: string | null;
  quantity: string | null;
  quoted_total: string | null;
  created_at: string;
}

function mapRow(row: FeedbackRow): FeedbackRecord {
  return {
    id: row.id,
    reason: row.reason as FeedbackReason,
    comment: row.comment,
    quoteId: row.quote_id,
    materialId: row.material_id,
    materialName: row.material_name,
    quantity: row.quantity !== null ? Number(row.quantity) : null,
    quotedTotal: row.quoted_total !== null ? Number(row.quoted_total) : null,
    createdAt: row.created_at,
  };
}

/**
 * Resolves the material/quantity/total snapshot server-side from the quote
 * or material record — never trusts the LLM to supply these, same
 * principle as generateQuote/createOrder. A bad/missing quoteId doesn't
 * fail the submission; the reason + comment still matter on their own.
 */
async function resolveSnapshot(input: SubmitFeedbackInput): Promise<{
  quoteId: string | null;
  materialId: string | null;
  materialName: string | null;
  quantity: number | null;
  quotedTotal: number | null;
}> {
  if (input.quoteId) {
    try {
      const quote = await getQuoteById(input.quoteId);
      const materialName = quote.lineItems.map((item) => item.materialName).join(", ");
      const quantity = quote.lineItems.reduce((sum, item) => sum + item.quantity, 0);
      return {
        quoteId: quote.id,
        materialId: quote.lineItems[0]?.materialId ?? null,
        materialName,
        quantity,
        quotedTotal: quote.finalTotal,
      };
    } catch {
      // Quote id was invalid/not found — fall through to materialId or bare reason.
    }
  }

  if (input.materialId) {
    try {
      const material = await getMaterialById(input.materialId);
      return {
        quoteId: null,
        materialId: material.id,
        materialName: material.name,
        quantity: null,
        quotedTotal: null,
      };
    } catch {
      // Material id was invalid — fall through to bare reason.
    }
  }

  return { quoteId: null, materialId: null, materialName: null, quantity: null, quotedTotal: null };
}

export async function submitFeedback(input: SubmitFeedbackInput): Promise<FeedbackRecord> {
  if (input.reason === "other" && !input.comment?.trim()) {
    throw new AppError('A comment is required when the reason is "other".', 400);
  }

  const snapshot = await resolveSnapshot(input);

  const result = await pool.query<FeedbackRow>(
    `INSERT INTO feedback (reason, comment, quote_id, material_id, material_name, quantity, quoted_total)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, reason, comment, quote_id, material_id, material_name, quantity, quoted_total, created_at`,
    [
      input.reason,
      input.comment?.trim() || null,
      snapshot.quoteId,
      snapshot.materialId,
      snapshot.materialName,
      snapshot.quantity,
      snapshot.quotedTotal,
    ],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Failed to record feedback", 500);
  }
  return mapRow(row);
}

export async function listFeedback(): Promise<FeedbackRecord[]> {
  const result = await pool.query<FeedbackRow>(
    `SELECT id, reason, comment, quote_id, material_id, material_name, quantity, quoted_total, created_at
     FROM feedback ORDER BY created_at DESC`,
  );
  return result.rows.map(mapRow);
}
