import type { Zone } from "@/modules/quotation/pricingEngine";
import type { VerifiedAddress } from "@/modules/shipping/shipping.types";

export interface QuoteLineItemRecord {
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

export interface QuoteRecord {
  id: string;
  quoteNumber: string;
  status: "active" | "expired" | "converted" | "rejected";
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  deliveryAddress: VerifiedAddress | null;
  zone: Zone;
  subtotal: number;
  discountTotal: number;
  discountedSubtotal: number;
  gstTotal: number;
  shippingCost: number;
  finalTotal: number;
  totalWeightKg: number;
  validUntil: string;
  createdAt: string;
  lineItems: QuoteLineItemRecord[];
}
