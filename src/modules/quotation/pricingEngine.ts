/**
 * Deterministic pricing math — knowledge-base doc §4. No LLM, no
 * external I/O. The LLM never computes any of this; it only narrates
 * results from generateQuote, which calls this engine.
 */

export type Zone = "A" | "B" | "C";

const DISCOUNT_TIERS: { min: number; max: number; percent: number }[] = [
  { min: 0, max: 49, percent: 0 },
  { min: 50, max: 199, percent: 5 },
  { min: 200, max: 499, percent: 8 },
  { min: 500, max: 999, percent: 12 },
  { min: 1000, max: Infinity, percent: 15 },
];

const SHIPPING_ZONES: Record<Zone, { base: number; perKgAbove100: number }> = {
  A: { base: 500, perKgAbove100: 2 },
  B: { base: 1000, perKgAbove100: 3 },
  C: { base: 1800, perKgAbove100: 5 },
};

export const FREE_SHIPPING_THRESHOLD = 100_000;
export const QUOTE_VALIDITY_DAYS = 7;

/** Round-half-up at 2 decimals, applied only at display/output points (§4.1). */
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getDiscountPercent(quantity: number): number {
  const tier = DISCOUNT_TIERS.find((t) => quantity >= t.min && quantity <= t.max);
  return tier?.percent ?? 0;
}

export function calculateShipping(zone: Zone, totalWeightKg: number): number {
  const { base, perKgAbove100 } = SHIPPING_ZONES[zone];
  const extraKg = Math.max(0, totalWeightKg - 100);
  return base + extraKg * perKgAbove100;
}

export class MoqViolationError extends Error {
  constructor(materialName: string, minOrderQty: number, unit: string) {
    super(`Quantity for ${materialName} must be at least ${minOrderQty} ${unit} (minimum order quantity).`);
    this.name = "MoqViolationError";
  }
}

export interface LineItemCalcInput {
  materialId: string;
  materialName: string;
  gradeCode: string | null;
  unit: string;
  unitPrice: number;
  gstRatePercent: number;
  weightPerUnitKg: number;
  minOrderQty: number;
  quantity: number;
}

export interface LineItemCalcResult {
  materialId: string;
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

export function calculateLineItem(input: LineItemCalcInput): LineItemCalcResult {
  if (input.quantity < input.minOrderQty) {
    throw new MoqViolationError(input.materialName, input.minOrderQty, input.unit);
  }

  const subtotal = input.unitPrice * input.quantity;
  const discountPercent = getDiscountPercent(input.quantity);
  const discountAmount = subtotal * (discountPercent / 100);
  const discountedSubtotal = subtotal - discountAmount;
  const gstAmount = discountedSubtotal * (input.gstRatePercent / 100);
  const lineWeightKg = input.weightPerUnitKg * input.quantity;

  return {
    materialId: input.materialId,
    materialName: input.materialName,
    gradeCode: input.gradeCode,
    unit: input.unit,
    unitPrice: input.unitPrice,
    quantity: input.quantity,
    discountPercent,
    discountAmount,
    subtotal,
    discountedSubtotal,
    gstRatePercent: input.gstRatePercent,
    gstAmount,
    lineWeightKg,
  };
}

export interface QuoteCalcResult {
  lineItems: LineItemCalcResult[];
  subtotal: number;
  discountTotal: number;
  discountedSubtotal: number;
  gstTotal: number;
  shippingCost: number;
  finalTotal: number;
  totalWeightKg: number;
  zone: Zone;
  validUntil: Date;
}

/**
 * Discount tiers apply per line item (§4.2). Shipping is computed once for
 * the whole quote from the combined weight (§4.3), and the free-shipping
 * threshold (§4.3.1) checks the combined discounted subtotal across all
 * line items, not any single one.
 */
export function calculateQuote(lineItemInputs: LineItemCalcInput[], zone: Zone): QuoteCalcResult {
  const rawLineItems = lineItemInputs.map(calculateLineItem);

  const subtotal = rawLineItems.reduce((sum, li) => sum + li.subtotal, 0);
  const discountTotal = rawLineItems.reduce((sum, li) => sum + li.discountAmount, 0);
  const discountedSubtotal = rawLineItems.reduce((sum, li) => sum + li.discountedSubtotal, 0);
  const gstTotal = rawLineItems.reduce((sum, li) => sum + li.gstAmount, 0);
  const totalWeightKg = rawLineItems.reduce((sum, li) => sum + li.lineWeightKg, 0);

  const shippingCost =
    discountedSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : calculateShipping(zone, totalWeightKg);
  const finalTotal = discountedSubtotal + gstTotal + shippingCost;

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + QUOTE_VALIDITY_DAYS);

  return {
    lineItems: rawLineItems.map((li) => ({
      ...li,
      discountAmount: roundCurrency(li.discountAmount),
      subtotal: roundCurrency(li.subtotal),
      discountedSubtotal: roundCurrency(li.discountedSubtotal),
      gstAmount: roundCurrency(li.gstAmount),
    })),
    subtotal: roundCurrency(subtotal),
    discountTotal: roundCurrency(discountTotal),
    discountedSubtotal: roundCurrency(discountedSubtotal),
    gstTotal: roundCurrency(gstTotal),
    shippingCost: roundCurrency(shippingCost),
    finalTotal: roundCurrency(finalTotal),
    totalWeightKg,
    zone,
    validUntil,
  };
}
