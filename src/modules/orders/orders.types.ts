import type { Zone } from "@/modules/quotation/pricingEngine";

export type OrderStatus =
  | "Order Received"
  | "Processing"
  | "Packing"
  | "Shipped"
  | "Out For Delivery"
  | "Delivered"
  | "Cancelled";

export interface OrderLineItemRecord {
  materialId: string | null;
  materialName: string;
  gradeCode: string | null;
  unit: string;
  unitPrice: number;
  quantity: number;
  discountPercent: number;
  discountAmount: number;
  subtotal: number;
  discountedSubtotal: number;
  gstRatePercent: number;
  gstAmount: number;
  lineWeightKg: number;
}

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
  address: string;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedAt: string;
}

export interface OrderRecord {
  id: string;
  trackingNumber: string;
  quoteId: string | null;
  status: OrderStatus;
  customer: CustomerDetails;
  zone: Zone;
  subtotal: number;
  discountTotal: number;
  discountedSubtotal: number;
  gstTotal: number;
  shippingCost: number;
  finalTotal: number;
  paymentStatus: "pending" | "paid" | "failed";
  paymentConfirmedAt: string | null;
  paymentReference: string | null;
  paymentFailureReason: string | null;
  createdAt: string;
  lineItems: OrderLineItemRecord[];
  statusHistory: OrderStatusHistoryEntry[];
}

export interface OrderSummaryLineItem {
  materialName: string;
  gradeCode: string | null;
  quantity: number;
  unit: string;
}

/** Lighter-weight shape for the admin list view — no full pricing
 * breakdown/status history per row. Customer email/phone/address are flat
 * columns on the orders table, so including them costs nothing extra.
 * lineItems are fetched in one batched second query (not a per-row join,
 * which would multiply order rows) — still just 2 queries total, not N+1. */
export interface OrderSummary {
  id: string;
  trackingNumber: string;
  status: OrderStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  zone: Zone;
  finalTotal: number;
  paymentStatus: "pending" | "paid" | "failed";
  createdAt: string;
  lineItems: OrderSummaryLineItem[];
}
