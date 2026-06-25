import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { getMaterialById } from "@/modules/materials/materials.service";
import {
  calculateQuote,
  MoqViolationError,
  type LineItemCalcInput,
  type Zone,
} from "@/modules/quotation/pricingEngine";
import type { QuoteLineItemRecord, QuoteRecord } from "@/modules/quotation/quotation.types";
import type { VerifiedAddress } from "@/modules/shipping/shipping.types";

export interface GenerateQuoteItemInput {
  materialId: string;
  quantity: number;
}

/** Same normalization convention as chatSessions.service.ts — keeps email matching case/whitespace-insensitive everywhere it's used as a lookup key. */
function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * Always reads material price/specs live — the same instant-price-update
 * guarantee as everywhere else. The resulting quote is then a frozen
 * snapshot: once generated, it never re-reads prices again, even if the
 * catalog changes before the quote expires (knowledge-base doc §4.6).
 */
export async function generateQuote(
  items: GenerateQuoteItemInput[],
  deliveryAddress: VerifiedAddress,
  customerEmail: string,
  customerName: string,
  customerPhone: string,
  sessionId?: string,
): Promise<QuoteRecord> {
  const email = normalizeEmail(customerEmail);
  const name = customerName.trim();
  const phone = customerPhone.trim();
  const zone = deliveryAddress.zone;
  const lineItemInputs: LineItemCalcInput[] = [];

  for (const item of items) {
    const material = await getMaterialById(item.materialId);
    lineItemInputs.push({
      materialId: material.id,
      materialName: material.name,
      gradeCode: material.gradeCode,
      unit: material.unit,
      unitPrice: material.unitPrice,
      gstRatePercent: material.gstRatePercent,
      weightPerUnitKg: material.weightPerUnitKg,
      minOrderQty: material.minOrderQty,
      quantity: item.quantity,
    });
  }

  let calculated;
  try {
    calculated = calculateQuote(lineItemInputs, zone);
  } catch (err) {
    if (err instanceof MoqViolationError) {
      throw new AppError(err.message, 400);
    }
    throw err;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const quoteResult = await client.query<{
      id: string;
      quote_number: string;
      status: string;
      valid_until: string;
      created_at: string;
    }>(
      `INSERT INTO quotes (
        zone, subtotal, discount_total, discounted_subtotal, gst_total,
        shipping_cost, final_total, total_weight_kg, valid_until,
        customer_email, customer_name, customer_phone, session_id,
        delivery_address_line, delivery_city, delivery_state,
        delivery_pincode, nearest_warehouse
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
      RETURNING id, quote_number, status, valid_until, created_at`,
      [
        calculated.zone,
        calculated.subtotal,
        calculated.discountTotal,
        calculated.discountedSubtotal,
        calculated.gstTotal,
        calculated.shippingCost,
        calculated.finalTotal,
        calculated.totalWeightKg,
        calculated.validUntil.toISOString(),
        email,
        name,
        phone,
        sessionId ?? null,
        deliveryAddress.addressLine,
        deliveryAddress.city,
        deliveryAddress.state,
        deliveryAddress.pincode,
        deliveryAddress.nearestWarehouse,
      ],
    );

    const quoteRow = quoteResult.rows[0];
    if (!quoteRow) {
      throw new AppError("Failed to create quote", 500);
    }

    const lineItems: QuoteLineItemRecord[] = [];
    for (const li of calculated.lineItems) {
      await client.query(
        `INSERT INTO quote_line_items (
          quote_id, material_id, material_name, grade_code, unit, unit_price,
          quantity, discount_percent, discount_amount, subtotal,
          discounted_subtotal, gst_rate_percent, gst_amount, line_weight_kg
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          quoteRow.id,
          li.materialId,
          li.materialName,
          li.gradeCode,
          li.unit,
          li.unitPrice,
          li.quantity,
          li.discountPercent,
          li.discountAmount,
          li.subtotal,
          li.discountedSubtotal,
          li.gstRatePercent,
          li.gstAmount,
          li.lineWeightKg,
        ],
      );
      lineItems.push({
        materialId: li.materialId,
        materialName: li.materialName,
        gradeCode: li.gradeCode,
        unit: li.unit,
        unitPrice: li.unitPrice,
        quantity: li.quantity,
        discountPercent: li.discountPercent,
        discountAmount: li.discountAmount,
        subtotal: li.subtotal,
        discountedSubtotal: li.discountedSubtotal,
        gstRatePercent: li.gstRatePercent,
        gstAmount: li.gstAmount,
        lineWeightKg: li.lineWeightKg,
      });
    }

    await client.query("COMMIT");

    return {
      id: quoteRow.id,
      quoteNumber: quoteRow.quote_number,
      status: quoteRow.status as QuoteRecord["status"],
      customerName: name,
      customerEmail: email,
      customerPhone: phone,
      deliveryAddress,
      zone: calculated.zone,
      subtotal: calculated.subtotal,
      discountTotal: calculated.discountTotal,
      discountedSubtotal: calculated.discountedSubtotal,
      gstTotal: calculated.gstTotal,
      shippingCost: calculated.shippingCost,
      finalTotal: calculated.finalTotal,
      totalWeightKg: calculated.totalWeightKg,
      validUntil: quoteRow.valid_until,
      createdAt: quoteRow.created_at,
      lineItems,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getQuoteById(id: string): Promise<QuoteRecord> {
  const quoteResult = await pool.query<{
    id: string;
    quote_number: string;
    status: string;
    customer_name: string | null;
    customer_email: string | null;
    customer_phone: string | null;
    zone: Zone;
    subtotal: string;
    discount_total: string;
    discounted_subtotal: string;
    gst_total: string;
    shipping_cost: string;
    final_total: string;
    total_weight_kg: string;
    valid_until: string;
    created_at: string;
    delivery_address_line: string | null;
    delivery_city: string | null;
    delivery_state: string | null;
    delivery_pincode: string | null;
    nearest_warehouse: "Mumbai" | "Delhi" | null;
  }>(
    `SELECT id, quote_number, status, customer_name, customer_email, customer_phone,
      zone, subtotal, discount_total, discounted_subtotal, gst_total,
      shipping_cost, final_total, total_weight_kg, valid_until, created_at,
      delivery_address_line, delivery_city, delivery_state, delivery_pincode,
      nearest_warehouse
     FROM quotes WHERE id = $1`,
    [id],
  );

  const quoteRow = quoteResult.rows[0];
  if (!quoteRow) {
    throw new AppError("Quote not found", 404);
  }

  const lineItemsResult = await pool.query<{
    material_id: string | null;
    material_name: string;
    grade_code: string | null;
    unit: string;
    unit_price: string;
    quantity: string;
    discount_percent: string;
    discount_amount: string;
    subtotal: string;
    discounted_subtotal: string;
    gst_rate_percent: string;
    gst_amount: string;
    line_weight_kg: string;
  }>(
    `SELECT material_id, material_name, grade_code, unit, unit_price, quantity,
      discount_percent, discount_amount, subtotal, discounted_subtotal,
      gst_rate_percent, gst_amount, line_weight_kg
     FROM quote_line_items WHERE quote_id = $1 ORDER BY created_at`,
    [id],
  );

  return {
    id: quoteRow.id,
    quoteNumber: quoteRow.quote_number,
    status: quoteRow.status as QuoteRecord["status"],
    customerName: quoteRow.customer_name,
    customerEmail: quoteRow.customer_email,
    customerPhone: quoteRow.customer_phone,
    deliveryAddress:
      quoteRow.delivery_address_line && quoteRow.delivery_city && quoteRow.delivery_state &&
      quoteRow.delivery_pincode && quoteRow.nearest_warehouse
        ? {
            addressLine: quoteRow.delivery_address_line,
            city: quoteRow.delivery_city,
            state: quoteRow.delivery_state,
            pincode: quoteRow.delivery_pincode,
            zone: quoteRow.zone,
            nearestWarehouse: quoteRow.nearest_warehouse,
          }
        : null,
    zone: quoteRow.zone,
    subtotal: Number(quoteRow.subtotal),
    discountTotal: Number(quoteRow.discount_total),
    discountedSubtotal: Number(quoteRow.discounted_subtotal),
    gstTotal: Number(quoteRow.gst_total),
    shippingCost: Number(quoteRow.shipping_cost),
    finalTotal: Number(quoteRow.final_total),
    totalWeightKg: Number(quoteRow.total_weight_kg),
    validUntil: quoteRow.valid_until,
    createdAt: quoteRow.created_at,
    lineItems: lineItemsResult.rows.map((row) => ({
      materialId: row.material_id,
      materialName: row.material_name,
      gradeCode: row.grade_code,
      unit: row.unit,
      unitPrice: Number(row.unit_price),
      quantity: Number(row.quantity),
      discountPercent: Number(row.discount_percent),
      discountAmount: Number(row.discount_amount),
      subtotal: Number(row.subtotal),
      discountedSubtotal: Number(row.discounted_subtotal),
      gstRatePercent: Number(row.gst_rate_percent),
      gstAmount: Number(row.gst_amount),
      lineWeightKg: Number(row.line_weight_kg),
    })),
  };
}

/**
 * Finds an still-open quote for the exact same customer + material, so a
 * repeat request doesn't silently spawn a duplicate quote — the customer
 * is asked whether to continue with the existing one instead.
 */
export async function findReusableQuote(
  customerEmail: string,
  materialId: string,
): Promise<QuoteRecord | null> {
  const result = await pool.query<{ id: string }>(
    `SELECT q.id FROM quotes q
     JOIN quote_line_items qli ON qli.quote_id = q.id
     WHERE q.customer_email = $1 AND qli.material_id = $2
       AND q.status = 'active' AND q.valid_until > now()
     ORDER BY q.created_at DESC LIMIT 1`,
    [normalizeEmail(customerEmail), materialId],
  );

  const row = result.rows[0];
  if (!row) return null;
  return getQuoteById(row.id);
}
