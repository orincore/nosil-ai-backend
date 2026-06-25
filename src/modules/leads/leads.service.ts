import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import type { LeadFollowUpStatus, LeadMaterialSummary, LeadRecord } from "@/modules/leads/leads.types";

/** How long a quote can sit with no further chat activity and no order
 * before it's surfaced as a lead the sales team should follow up on. */
const INACTIVITY_MINUTES = 5;

interface LeadRow {
  id: string;
  quote_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  final_total: string;
  created_at: string;
  follow_up_status: string;
  follow_up_note: string | null;
  last_activity_at: string;
}

const LEAD_COLUMNS = `
  q.id, q.quote_number, q.customer_name, q.customer_email, q.customer_phone,
  q.final_total, q.created_at, q.follow_up_status, q.follow_up_note,
  COALESCE(cs.last_message_at, q.created_at) AS last_activity_at
`;

const LEAD_FROM = `
  FROM quotes q
  LEFT JOIN chat_sessions cs ON cs.session_id = q.session_id
`;

async function attachMaterials(rows: LeadRow[]): Promise<LeadRecord[]> {
  const quoteIds = rows.map((row) => row.id);
  const materialsByQuoteId = new Map<string, LeadMaterialSummary[]>();

  if (quoteIds.length > 0) {
    const lineItemsResult = await pool.query<{
      quote_id: string;
      material_name: string;
      grade_code: string | null;
      quantity: string;
      unit: string;
    }>(
      `SELECT quote_id, material_name, grade_code, quantity, unit
       FROM quote_line_items WHERE quote_id = ANY($1::uuid[]) ORDER BY created_at`,
      [quoteIds],
    );

    for (const item of lineItemsResult.rows) {
      const existing = materialsByQuoteId.get(item.quote_id) ?? [];
      existing.push({
        materialName: item.material_name,
        gradeCode: item.grade_code,
        quantity: Number(item.quantity),
        unit: item.unit,
      });
      materialsByQuoteId.set(item.quote_id, existing);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    quoteNumber: row.quote_number,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    materials: materialsByQuoteId.get(row.id) ?? [],
    finalTotal: Number(row.final_total),
    quoteCreatedAt: row.created_at,
    lastActivityAt: row.last_activity_at,
    followUpStatus: row.follow_up_status as LeadFollowUpStatus,
    followUpNote: row.follow_up_note,
  }));
}

/**
 * Quotes that never converted into an order (status != 'converted') and
 * have had no further chat activity for INACTIVITY_MINUTES — the customer
 * saw a price and went quiet. Resolved leads drop off this list once
 * marked, so the queue only ever shows what still needs attention.
 */
export async function listAbandonedLeads(): Promise<LeadRecord[]> {
  const result = await pool.query<LeadRow>(
    `SELECT ${LEAD_COLUMNS} ${LEAD_FROM}
     WHERE q.status != 'converted'
       AND q.customer_name IS NOT NULL
       AND q.customer_email IS NOT NULL
       AND q.customer_phone IS NOT NULL
       AND q.follow_up_status != 'resolved'
       AND COALESCE(cs.last_message_at, q.created_at) < now() - ($1 * interval '1 minute')
     ORDER BY COALESCE(cs.last_message_at, q.created_at) ASC`,
    [INACTIVITY_MINUTES],
  );

  return attachMaterials(result.rows);
}

export async function updateLeadFollowUp(
  quoteId: string,
  status: LeadFollowUpStatus,
  note?: string,
): Promise<LeadRecord> {
  const updateResult = await pool.query<{ id: string }>(
    `UPDATE quotes
     SET follow_up_status = $1,
         follow_up_note = $2,
         followed_up_at = CASE WHEN $1 != 'open' THEN now() ELSE NULL END
     WHERE id = $3
     RETURNING id`,
    [status, note?.trim() || null, quoteId],
  );

  if (!updateResult.rows[0]) {
    throw new AppError("Lead not found", 404);
  }

  // RETURNING can't see the joined chat_sessions row, so re-select via the
  // same shape listAbandonedLeads uses (just scoped to this one id, with no
  // abandonment filters — the caller needs the fresh record regardless of
  // whether it still qualifies as "abandoned" after this update).
  const leadResult = await pool.query<LeadRow>(`SELECT ${LEAD_COLUMNS} ${LEAD_FROM} WHERE q.id = $1`, [
    quoteId,
  ]);
  const row = leadResult.rows[0];
  if (!row) {
    throw new AppError("Lead not found", 404);
  }

  const record = (await attachMaterials([row]))[0];
  if (!record) {
    throw new AppError("Lead not found", 404);
  }
  return record;
}
