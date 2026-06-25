import { describe, expect, it } from "vitest";
import {
  calculateLineItem,
  calculateQuote,
  calculateShipping,
  getDiscountPercent,
  MoqViolationError,
  roundCurrency,
} from "@/modules/quotation/pricingEngine";

describe("getDiscountPercent (knowledge-base doc §4.2)", () => {
  it.each([
    [1, 0],
    [49, 0],
    [50, 5],
    [199, 5],
    [200, 8],
    [499, 8],
    [500, 12],
    [999, 12],
    [1000, 15],
    [50000, 15],
  ])("quantity %i -> %i%%", (quantity, expected) => {
    expect(getDiscountPercent(quantity)).toBe(expected);
  });
});

describe("calculateShipping (§4.3)", () => {
  it("Zone A: base only at or below 100kg", () => {
    expect(calculateShipping("A", 100)).toBe(500);
    expect(calculateShipping("A", 50)).toBe(500);
  });

  it("Zone A: base + per-kg above 100kg", () => {
    expect(calculateShipping("A", 150)).toBe(500 + 50 * 2);
  });

  it("Zone B base and per-kg rate", () => {
    expect(calculateShipping("B", 100)).toBe(1000);
    expect(calculateShipping("B", 600)).toBe(1000 + 500 * 3);
  });

  it("Zone C base and per-kg rate", () => {
    expect(calculateShipping("C", 100)).toBe(1800);
    expect(calculateShipping("C", 300)).toBe(1800 + 200 * 5);
  });
});

describe("roundCurrency", () => {
  it("rounds half up at 2 decimals", () => {
    expect(roundCurrency(1.005)).toBeCloseTo(1.01, 2);
    expect(roundCurrency(29462.395)).toBeCloseTo(29462.4, 2);
    expect(roundCurrency(10)).toBe(10);
  });
});

describe("calculateLineItem", () => {
  const baseInput = {
    materialId: "m1",
    materialName: "Accelerator CBS",
    gradeCode: "CBS",
    unit: "kg",
    unitPrice: 310,
    gstRatePercent: 18,
    weightPerUnitKg: 1,
    minOrderQty: 25,
  };

  it("rejects quantity below MOQ", () => {
    expect(() => calculateLineItem({ ...baseInput, quantity: 10 })).toThrow(MoqViolationError);
  });

  it("computes subtotal, discount, GST, and weight correctly", () => {
    const result = calculateLineItem({ ...baseInput, quantity: 600 });
    expect(result.subtotal).toBe(310 * 600);
    expect(result.discountPercent).toBe(12);
    expect(result.discountAmount).toBeCloseTo(186000 * 0.12, 5);
    expect(result.discountedSubtotal).toBeCloseTo(186000 - 186000 * 0.12, 5);
    expect(result.gstAmount).toBeCloseTo(result.discountedSubtotal * 0.18, 5);
    expect(result.lineWeightKg).toBe(600);
  });
});

describe("calculateQuote — matches the knowledge-base doc §4.4 worked example exactly", () => {
  it("Accelerator CBS, ₹310/kg, 600kg, Zone B, GST 18%", () => {
    const result = calculateQuote(
      [
        {
          materialId: "m1",
          materialName: "Accelerator CBS",
          gradeCode: "CBS",
          unit: "kg",
          unitPrice: 310,
          gstRatePercent: 18,
          weightPerUnitKg: 1,
          minOrderQty: 25,
          quantity: 600,
        },
      ],
      "B",
    );

    // Subtotal = 310 * 600 = 186,000
    expect(result.subtotal).toBe(186000);
    // Quantity 600 -> tier 500-999 -> 12% discount = 22,320
    expect(result.discountTotal).toBe(22320);
    // Discounted subtotal = 186,000 - 22,320 = 163,680
    expect(result.discountedSubtotal).toBe(163680);
    // GST 18% of 163,680 = 29,462.40
    expect(result.gstTotal).toBeCloseTo(29462.4, 2);
    // Discounted subtotal >= 100,000 -> shipping waived
    expect(result.shippingCost).toBe(0);
    // Final total = 163,680 + 29,462.40 + 0 = 193,142.40
    expect(result.finalTotal).toBeCloseTo(193142.4, 2);
  });
});

describe("calculateQuote — multi-item behavior", () => {
  const cbs = {
    materialId: "m1",
    materialName: "Accelerator CBS",
    gradeCode: "CBS",
    unit: "kg",
    unitPrice: 100,
    gstRatePercent: 18,
    weightPerUnitKg: 1,
    minOrderQty: 1,
    quantity: 40, // below 50 -> 0% discount, small order
  };
  const tdq = {
    materialId: "m2",
    materialName: "Antioxidant TDQ",
    gradeCode: "TDQ",
    unit: "kg",
    unitPrice: 50,
    gstRatePercent: 18,
    weightPerUnitKg: 1,
    minOrderQty: 1,
    quantity: 40,
  };

  it("applies the discount tier per line item independently, not pooled", () => {
    const result = calculateQuote([cbs, tdq], "A");
    // Each line individually is 40 units -> 0% tier, even though combined
    // quantity (80) would cross the 50-unit tier if pooled incorrectly.
    expect(result.lineItems[0]?.discountPercent).toBe(0);
    expect(result.lineItems[1]?.discountPercent).toBe(0);
  });

  it("computes shipping once from combined weight, not per line item", () => {
    const result = calculateQuote([cbs, tdq], "A");
    // Combined weight = 40 + 40 = 80kg, under 100kg -> base only
    expect(result.totalWeightKg).toBe(80);
    expect(result.shippingCost).toBe(500);
  });

  it("sets validUntil 7 days out", () => {
    const before = Date.now();
    const result = calculateQuote([cbs], "A");
    const diffDays = (result.validUntil.getTime() - before) / (1000 * 60 * 60 * 24);
    expect(diffDays).toBeGreaterThan(6.9);
    expect(diffDays).toBeLessThan(7.1);
  });
});
