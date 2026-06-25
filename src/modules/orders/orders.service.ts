import { randomUUID } from "node:crypto";
import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { getQuoteById } from "@/modules/quotation/quotation.service";
import { releaseStock, reserveStock } from "@/modules/inventory/inventory.service";
import { calculateShipping, FREE_SHIPPING_THRESHOLD, roundCurrency } from "@/modules/quotation/pricingEngine";
import type {
  CustomerDetails,
  OrderLineItemRecord,
  OrderRecord,
  OrderStatus,
  OrderStatusHistoryEntry,
  OrderSummary,
} from "@/modules/orders/orders.types";
import type { VerifiedAddress } from "@/modules/shipping/shipping.types";
import { signOrderDetailsUpdateToken } from "@/utils/jwt";
import { logger } from "@/utils/logger";

/** Same fixed demo value as the conversation-history OTP gateway — no real OTP is sent. */
const DUMMY_OTP = "123456";

function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

function formatDeliveryAddress(address: VerifiedAddress): string {
  return `${address.addressLine}, ${address.city}, ${address.state} ${address.pincode}`;
}

interface OrderRow {
  id: string;
  tracking_number: string;
  quote_id: string | null;
  status: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  delivery_address: string;
  zone: string;
  subtotal: string;
  discount_total: string;
  discounted_subtotal: string;
  gst_total: string;
  shipping_cost: string;
  final_total: string;
  payment_status: string;
  payment_confirmed_at: string | null;
  payment_reference: string | null;
  payment_failure_reason: string | null;
  created_at: string;
}

const ORDER_COLUMNS = `
  id, tracking_number, quote_id, status, customer_name, customer_email,
  customer_phone, delivery_address, zone, subtotal, discount_total,
  discounted_subtotal, gst_total, shipping_cost, final_total,
  payment_status, payment_confirmed_at, payment_reference,
  payment_failure_reason, created_at
`;

async function getLineItems(orderId: string): Promise<OrderLineItemRecord[]> {
  const result = await pool.query<{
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
     FROM order_line_items WHERE order_id = $1 ORDER BY created_at`,
    [orderId],
  );

  return result.rows.map((item) => ({
    materialId: item.material_id,
    materialName: item.material_name,
    gradeCode: item.grade_code,
    unit: item.unit,
    unitPrice: Number(item.unit_price),
    quantity: Number(item.quantity),
    discountPercent: Number(item.discount_percent),
    discountAmount: Number(item.discount_amount),
    subtotal: Number(item.subtotal),
    discountedSubtotal: Number(item.discounted_subtotal),
    gstRatePercent: Number(item.gst_rate_percent),
    gstAmount: Number(item.gst_amount),
    lineWeightKg: Number(item.line_weight_kg),
  }));
}

async function getStatusHistory(orderId: string): Promise<OrderStatusHistoryEntry[]> {
  const result = await pool.query<{ status: string; changed_at: string }>(
    `SELECT status, changed_at FROM order_status_history WHERE order_id = $1 ORDER BY changed_at`,
    [orderId],
  );
  return result.rows.map((row) => ({
    status: row.status as OrderStatus,
    changedAt: row.changed_at,
  }));
}

async function buildOrderRecord(row: OrderRow): Promise<OrderRecord> {
  const [lineItems, statusHistory] = await Promise.all([
    getLineItems(row.id),
    getStatusHistory(row.id),
  ]);

  return {
    id: row.id,
    trackingNumber: row.tracking_number,
    quoteId: row.quote_id,
    status: row.status as OrderStatus,
    customer: {
      name: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
      address: row.delivery_address,
    },
    zone: row.zone as OrderRecord["zone"],
    subtotal: Number(row.subtotal),
    discountTotal: Number(row.discount_total),
    discountedSubtotal: Number(row.discounted_subtotal),
    gstTotal: Number(row.gst_total),
    shippingCost: Number(row.shipping_cost),
    finalTotal: Number(row.final_total),
    paymentStatus: row.payment_status as OrderRecord["paymentStatus"],
    paymentConfirmedAt: row.payment_confirmed_at,
    paymentReference: row.payment_reference,
    paymentFailureReason: row.payment_failure_reason,
    createdAt: row.created_at,
    lineItems,
    statusHistory,
  };
}

/**
 * Converts an active, unexpired quote into an order with stock reserved and
 * payment left "pending" — NOT paid yet (knowledge-base doc §6: stock is
 * reserved at order creation, held until payment is confirmed, separately).
 * A dummy payment gateway step follows: see confirmOrderPayment(). Reserves
 * stock for every line item atomically (all-or-nothing — if any material
 * has gone out of stock since the quote was generated, the whole order is
 * rolled back, nothing partially reserved), and marks the quote as
 * converted so it can't be reused for a second order attempt.
 */
export async function createOrder(quoteId: string): Promise<OrderRecord> {
  const quote = await getQuoteById(quoteId);

  if (quote.status === "converted") {
    throw new AppError("This quote has already been converted into an order.", 409);
  }
  if (quote.status === "rejected") {
    throw new AppError("This quote was rejected and can't be converted into an order.", 409);
  }
  if (new Date(quote.validUntil).getTime() < Date.now()) {
    throw new AppError("This quote has expired. Please request a new quote.", 410);
  }
  if (!quote.customerName || !quote.customerEmail || !quote.customerPhone || !quote.deliveryAddress) {
    throw new AppError(
      "This quote is missing contact details or a verified delivery address — please request a new quote.",
      409,
    );
  }

  const customer: CustomerDetails = {
    name: quote.customerName,
    phone: quote.customerPhone,
    email: quote.customerEmail,
    address: formatDeliveryAddress(quote.deliveryAddress),
  };

  for (const item of quote.lineItems) {
    if (!item.materialId) {
      throw new AppError(
        `${item.materialName} is no longer available in the catalog. Please request a new quote.`,
        409,
      );
    }
  }

  let orderId = "";
  const paymentReference = `PAY-${randomUUID().split("-")[0]?.toUpperCase()}`;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const item of quote.lineItems) {
      // materialId presence already checked above.
      await reserveStock(item.materialId as string, item.quantity, client);
    }

    const orderResult = await client.query<{ id: string; created_at: string }>(
      `INSERT INTO orders (
        quote_id, customer_name, customer_email, customer_phone, delivery_address,
        zone, subtotal, discount_total, discounted_subtotal, gst_total,
        shipping_cost, final_total, payment_status, payment_reference
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', $13)
      RETURNING id, created_at`,
      [
        quote.id,
        customer.name,
        customer.email,
        customer.phone,
        customer.address,
        quote.zone,
        quote.subtotal,
        quote.discountTotal,
        quote.discountedSubtotal,
        quote.gstTotal,
        quote.shippingCost,
        quote.finalTotal,
        paymentReference,
      ],
    );

    const insertedId = orderResult.rows[0]?.id;
    if (!insertedId) {
      throw new AppError("Failed to create order", 500);
    }
    orderId = insertedId;

    for (const item of quote.lineItems) {
      await client.query(
        `INSERT INTO order_line_items (
          order_id, material_id, material_name, grade_code, unit, unit_price,
          quantity, discount_percent, discount_amount, subtotal,
          discounted_subtotal, gst_rate_percent, gst_amount, line_weight_kg
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          orderId,
          item.materialId,
          item.materialName,
          item.gradeCode,
          item.unit,
          item.unitPrice,
          item.quantity,
          item.discountPercent,
          item.discountAmount,
          item.subtotal,
          item.discountedSubtotal,
          item.gstRatePercent,
          item.gstAmount,
          item.lineWeightKg,
        ],
      );
    }

    await client.query(
      `INSERT INTO order_status_history (order_id, status) VALUES ($1, 'Order Received')`,
      [orderId],
    );

    await client.query("UPDATE quotes SET status = 'converted' WHERE id = $1", [quote.id]);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return getOrderById(orderId);
}

/**
 * Dummy OTP gateway, same demo convention as conversation-history lookup
 * — no real OTP is sent. Always a no-op regardless of whether the email
 * actually matches the order, so this step alone never reveals whether
 * an email is associated with a given tracking number.
 */
export async function requestOrderDetailsUpdateOtp(trackingNumber: string, email: string): Promise<void> {
  logger.info({ trackingNumber, email }, "Dummy OTP requested for order details-update");
}

/**
 * The real ownership check. The OTP itself is a fixed demo value, but
 * this also requires the submitted email to match the order's registered
 * email — without that, anyone who knows or guesses a tracking number
 * (they're sequential) could update someone else's order. One generic
 * error covers both failure cases so it never reveals which one was
 * wrong. Covers both contact-detail and address changes — see
 * updateOrderDetails below.
 */
export async function verifyOrderDetailsUpdateOtp(
  trackingNumber: string,
  email: string,
  otp: string,
): Promise<string> {
  const order = await getOrderByTrackingNumber(trackingNumber.toUpperCase()).catch(() => null);
  const matches =
    order !== null && normalizeEmail(order.customer.email) === normalizeEmail(email) && otp === DUMMY_OTP;

  if (!matches) {
    throw new AppError("Incorrect OTP or these details don't match this order.", 401);
  }

  return signOrderDetailsUpdateToken(trackingNumber.toUpperCase());
}

export interface OrderDetailsUpdateInput {
  name?: string;
  email?: string;
  phone?: string;
  address?: VerifiedAddress;
}

/**
 * Updates an existing order's contact details (name/email/phone) and/or
 * delivery address — only allowed before dispatch (the same pre-shipment
 * statuses updateOrderStatus treats as still cancellable, see
 * CANCELLABLE_FROM below). Only the fields actually provided are changed;
 * the rest are left as-is. Recomputes shipping cost and final total only
 * when the address changes (zone-dependent); subtotal, discount, and GST
 * never change here since those depend on materials/quantities, not
 * contact info or address. Only reachable via a token issued by
 * verifyOrderDetailsUpdateOtp above — never directly by the LLM.
 */
export async function updateOrderDetails(
  trackingNumber: string,
  updates: OrderDetailsUpdateInput,
): Promise<OrderRecord> {
  const order = await getOrderByTrackingNumber(trackingNumber);

  if (!CANCELLABLE_FROM.includes(order.status)) {
    throw new AppError(
      `This order has already reached "${order.status}" and its details can no longer be changed.`,
      409,
    );
  }

  const setClauses: string[] = [];
  const values: (string | number)[] = [];

  if (updates.name) {
    values.push(updates.name);
    setClauses.push(`customer_name = $${values.length}`);
  }
  if (updates.email) {
    values.push(normalizeEmail(updates.email));
    setClauses.push(`customer_email = $${values.length}`);
  }
  if (updates.phone) {
    values.push(updates.phone);
    setClauses.push(`customer_phone = $${values.length}`);
  }
  if (updates.address) {
    const totalWeightKg = order.lineItems.reduce((sum, item) => sum + item.lineWeightKg, 0);
    const shippingCost =
      order.discountedSubtotal >= FREE_SHIPPING_THRESHOLD
        ? 0
        : calculateShipping(updates.address.zone, totalWeightKg);
    const finalTotal = roundCurrency(order.discountedSubtotal + order.gstTotal + shippingCost);

    values.push(formatDeliveryAddress(updates.address));
    setClauses.push(`delivery_address = $${values.length}`);
    values.push(updates.address.zone);
    setClauses.push(`zone = $${values.length}`);
    values.push(roundCurrency(shippingCost));
    setClauses.push(`shipping_cost = $${values.length}`);
    values.push(finalTotal);
    setClauses.push(`final_total = $${values.length}`);
  }

  if (setClauses.length === 0) {
    throw new AppError("No changes were provided.", 400);
  }

  values.push(order.id);
  await pool.query(`UPDATE orders SET ${setClauses.join(", ")} WHERE id = $${values.length}`, values);

  return getOrderById(order.id);
}

/**
 * The dummy payment gateway step. In this prototype there's no real
 * processor, so the outcome is chosen explicitly by whoever calls this
 * (the frontend's "simulate success/failure" buttons) rather than decided
 * by the LLM or randomly — mirrors how sandbox/test-mode payment gateways
 * let you trigger either outcome on purpose. On failure, the stock
 * reserved at order creation is released immediately rather than waiting
 * for the 24-hour hold to lapse (knowledge-base doc §6).
 */
export async function confirmOrderPayment(
  orderId: string,
  outcome: "success" | "failure",
): Promise<OrderRecord> {
  const order = await getOrderById(orderId);

  if (order.paymentStatus !== "pending") {
    throw new AppError(`Payment for this order has already been ${order.paymentStatus}.`, 409);
  }

  if (outcome === "success") {
    await pool.query(
      `UPDATE orders SET payment_status = 'paid', payment_confirmed_at = now() WHERE id = $1`,
      [orderId],
    );
    return getOrderById(orderId);
  }

  const failureReason = "Card declined (simulated failure)";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const item of order.lineItems) {
      if (item.materialId) {
        await releaseStock(item.materialId, item.quantity, client);
      }
    }

    await client.query(
      `UPDATE orders SET payment_status = 'failed', payment_failure_reason = $1, status = 'Cancelled' WHERE id = $2`,
      [failureReason, orderId],
    );
    await client.query(`INSERT INTO order_status_history (order_id, status) VALUES ($1, 'Cancelled')`, [
      orderId,
    ]);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return getOrderById(orderId);
}

export async function getOrderById(id: string): Promise<OrderRecord> {
  const result = await pool.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [id]);
  const row = result.rows[0];
  if (!row) {
    throw new AppError("Order not found", 404);
  }
  return buildOrderRecord(row);
}

export async function getOrderByTrackingNumber(trackingNumber: string): Promise<OrderRecord> {
  const result = await pool.query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM orders WHERE tracking_number = $1`,
    [trackingNumber],
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError("No order found with that tracking number", 404);
  }
  return buildOrderRecord(row);
}

export async function listOrders(): Promise<OrderSummary[]> {
  const result = await pool.query<{
    id: string;
    tracking_number: string;
    status: string;
    customer_name: string;
    customer_email: string;
    customer_phone: string;
    delivery_address: string;
    zone: string;
    final_total: string;
    payment_status: string;
    created_at: string;
  }>(
    `SELECT id, tracking_number, status, customer_name, customer_email, customer_phone,
      delivery_address, zone, final_total, payment_status, created_at
     FROM orders ORDER BY created_at DESC`,
  );

  const orderIds = result.rows.map((row) => row.id);
  const lineItemsByOrderId = new Map<string, OrderSummary["lineItems"]>();

  if (orderIds.length > 0) {
    const lineItemsResult = await pool.query<{
      order_id: string;
      material_name: string;
      grade_code: string | null;
      quantity: string;
      unit: string;
    }>(
      `SELECT order_id, material_name, grade_code, quantity, unit
       FROM order_line_items WHERE order_id = ANY($1::uuid[]) ORDER BY created_at`,
      [orderIds],
    );

    for (const item of lineItemsResult.rows) {
      const existing = lineItemsByOrderId.get(item.order_id) ?? [];
      existing.push({
        materialName: item.material_name,
        gradeCode: item.grade_code,
        quantity: Number(item.quantity),
        unit: item.unit,
      });
      lineItemsByOrderId.set(item.order_id, existing);
    }
  }

  return result.rows.map((row) => ({
    id: row.id,
    trackingNumber: row.tracking_number,
    status: row.status as OrderStatus,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    deliveryAddress: row.delivery_address,
    zone: row.zone as OrderSummary["zone"],
    finalTotal: Number(row.final_total),
    paymentStatus: row.payment_status as OrderSummary["paymentStatus"],
    createdAt: row.created_at,
    lineItems: lineItemsByOrderId.get(row.id) ?? [],
  }));
}

const STATUS_SEQUENCE: OrderStatus[] = [
  "Order Received",
  "Processing",
  "Packing",
  "Shipped",
  "Out For Delivery",
  "Delivered",
];

const CANCELLABLE_FROM: OrderStatus[] = ["Order Received", "Processing", "Packing"];

function isValidTransition(current: OrderStatus, next: OrderStatus): boolean {
  if (next === "Cancelled") return CANCELLABLE_FROM.includes(current);
  const currentIndex = STATUS_SEQUENCE.indexOf(current);
  const nextIndex = STATUS_SEQUENCE.indexOf(next);
  if (currentIndex === -1 || nextIndex === -1) return false;
  return nextIndex === currentIndex + 1;
}

export async function updateOrderStatus(id: string, nextStatus: OrderStatus): Promise<OrderRecord> {
  const order = await getOrderById(id);

  if (!isValidTransition(order.status, nextStatus)) {
    throw new AppError(
      `Cannot move an order from "${order.status}" to "${nextStatus}". Status must advance one step at a time` +
        ` (${STATUS_SEQUENCE.join(" → ")}), or be cancelled before it ships.`,
      400,
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE orders SET status = $1 WHERE id = $2", [nextStatus, id]);
    await client.query("INSERT INTO order_status_history (order_id, status) VALUES ($1, $2)", [
      id,
      nextStatus,
    ]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return getOrderById(id);
}
