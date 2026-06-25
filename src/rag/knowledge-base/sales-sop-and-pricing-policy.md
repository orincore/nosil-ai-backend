# Nocil Limited

## Sales SOP & Pricing Policy — Single Source of Truth

> **Document status:** Authoritative. This document is ingested into the RAG
> knowledge base (Sales SOP namespace) so the AI sales assistant can *explain*
> policy to customers in natural language. It is also the exact specification
> that the backend Quotation Engine (`backend/src/modules/quotation`) must
> implement in code.
>
> **Hard rule:** The numbers in this document and the numbers produced by the
> backend pricing engine must always match. The LLM is NEVER permitted to
> compute a price, discount, tax, or shipping cost itself — it only retrieves
> and explains the policy below; all arithmetic happens in backend TypeScript
> via the `generateQuote` tool. If this policy changes, update this document
> first, then update the pricing engine code to match, then trigger
> re-ingestion so RAG reflects the change immediately.
>
> **Last updated:** 2026-06-25 · **Version:** 1.2 (delivery zone is now
> resolved automatically from a verified address instead of asked as a
> manual Zone A/B/C choice — see §4.3.0)

---

## 1. Company Profile

Nocil Limited is a B2B supplier of rubber processing and compounding
chemicals — accelerators, antioxidants, antidegradants, and
pre-vulcanization inhibitors — sold in bulk to tire manufacturers, rubber
goods manufacturers, and compound formulators across India. The catalog
uses generic, industry-standard chemical grade names (MBT, MBTS, CBS, TDQ,
PVI, etc.), which are generic compound designations used industry-wide,
not brand-specific.

- **Currency:** Indian Rupees (INR / ₹)
- **Tax regime:** Indian GST (Goods & Services Tax)
- **Operating regions:** Pan-India, shipped from regional warehouses
- **Business hours (human escalation):** Mon–Sat, 09:30–18:30 IST

---

## 2. Product Categories

| Category | Function | Example Grades | Unit of Measure |
|---|---|---|---|
| Accelerators | Speeds up vulcanization, permits curing at lower temperature with greater efficiency | MBT, MBTS, ZMBT, CBS, NS, MOR, DCBS, TMT, ZDC, ZDBC, DHTS | per kg / per 25kg bag |
| Antioxidants | Protects the rubber compound from heat degradation during processing, moulding, and service life | TDQ, TDQ-HP, SP | per kg / per 25kg bag |
| Antidegradants | Protects the vulcanizate from oxygen, ozone, UV light, flex fatigue, and metallic poisoning | Grade 13 | per kg / per 25kg bag |
| Pre-Vulcanization Inhibitors (PVI) | Improves processability, storage life, and flow of the rubber compound during moulding | PVI | per kg / per 25kg bag |

Each material record in the database carries: `name`, `category`,
`grade_code`, `unit`, `unit_price`, `gst_rate_percent`, `min_order_qty`,
`weight_per_unit_kg`, `total_stock`, `reserved_stock`, `specifications`,
`certifications`. `available_stock` is never stored directly — it is always
`total_stock − reserved_stock` (see §6), computed by the database itself so
it can never drift out of sync.

---

## 3. Sales Conversation SOP (How the AI Assistant Should Behave)

1. **Greet & qualify intent.** If the customer doesn't immediately ask about
   a material, the assistant should ask: *"Are you looking to purchase a
   material today?"*
2. **Collect requirements** before quoting:
   - Material name (must match or fuzzy-match a catalog item)
   - Quantity required
   - Any technical/specification requirements (grade, size, certification)
   - Complete delivery address — a street/area line, city, and 6-digit
     pincode. The assistant verifies this (§4.3.0) and the zone/warehouse
     are then fully automatic; the customer is never asked to specify a
     zone directly.
3. **Never promise a price verbally from memory.** The assistant must call
   `checkInventory`, `verifyDeliveryAddress`, and `generateQuote` — it must
   not estimate, round, guess a zone, or recall a price from a prior
   conversation turn without re-querying.
4. **Never state a zone/shipping cost without a verified address.** If the
   customer asks "what would shipping cost to X" before giving a full
   address with pincode, ask for the complete address first — don't
   estimate a zone from a city or state name alone.
5. **If requested specifications don't match any catalog item or available
   stock is insufficient**, the assistant should say so plainly and offer the
   closest alternative — never silently substitute.
6. **On rejection**, always ask which reason applies (see §9) before ending
   the conversation, and confirm the feedback was recorded.
7. **Escalate to a human agent** (see §8) rather than attempting to resolve
   out-of-policy requests (custom pricing, credit terms, disputes).

---

## 4. Pricing & Quotation Formula (Authoritative)

This is the exact calculation the Quotation Engine performs. All values are
read live from the database at the moment of quote generation — never cached.

### 4.1 Step-by-step formula

```
Step 1 — Subtotal
  Subtotal = Unit Price (live from DB) × Quantity

Step 2 — Quantity Discount
  Discount % = lookup from Quantity Discount Tiers (Table 4.2) based on Quantity
  Discount Amount = Subtotal × Discount %

Step 3 — Discounted Subtotal
  Discounted Subtotal = Subtotal − Discount Amount

Step 4 — GST
  GST Amount = Discounted Subtotal × GST Rate % (per-material gst_rate_percent,
               default 18% if not specified on the material record)

Step 5 — Shipping
  Shipping Cost = computed from Shipping Formula (Table 4.3), based on
                  total shipment weight and delivery zone.
  Shipping waived entirely if Discounted Subtotal ≥ ₹100,000 (see 4.3.1)

Step 6 — Final Total
  Final Total = Discounted Subtotal + GST Amount + Shipping Cost

All currency values are rounded to 2 decimal places using standard
round-half-up rounding, applied ONLY at the final display step of each line
(Subtotal, Discount, GST, Shipping, Final Total) — intermediate calculations
use full floating precision to avoid compounding rounding errors.
```

### 4.2 Quantity Discount Tiers

| Quantity Range | Discount % |
|---|---|
| 1 – 49 units | 0% |
| 50 – 199 units | 5% |
| 200 – 499 units | 8% |
| 500 – 999 units | 12% |
| 1000+ units | 15% |

> Tiers apply per line item (per material, per quote), not across the whole
> cart. "Units" means whatever the material's `unit` field defines (kg,
> piece, tonne, bag, litre, metre).

### 4.3.0 Warehouses & Automatic Zone Determination

We dispatch from two warehouses: **Mumbai, Maharashtra** and **Delhi,
NCT** (`WAREHOUSE_MUMBAI_LOCATION` / `WAREHOUSE_DELHI_LOCATION` in the
backend's environment config). The customer is **never** asked to pick a
delivery zone themselves — they provide a complete delivery address
(street/area line, city, and 6-digit pincode), and the assistant calls
`verifyDeliveryAddress` to:

1. **Verify the address is real to city/area level** — the pincode is
   checked against India Post's official pincode/post-office data, and
   the given city must match the district/area registered to that
   pincode. An address that fails this check is never quoted against;
   the customer is asked to correct it.
2. **Resolve the zone and nearest warehouse automatically**, from the
   verified address's official state — a simplified state-level
   classification (`backend/src/modules/shipping/zoneResolver.ts`), not
   real-time route distance:

| Zone | Definition | Nearest Warehouse Rule |
|---|---|---|
| Zone A | Same state as a warehouse | Maharashtra → Mumbai · Delhi (NCT) → Delhi |
| Zone B | A state bordering a warehouse's state | Gujarat, Madhya Pradesh, Chhattisgarh, Telangana, Karnataka, Goa → Mumbai · Haryana, Uttar Pradesh, Punjab, Rajasthan → Delhi |
| Zone C | Every other state/UT | Assigned a nearest warehouse by a rough West/South vs. North/East split, for display purposes only — Zone C's shipping cost is a flat formula regardless of which warehouse |

The resolved zone and warehouse are frozen onto the quote at generation
time, exactly like price (§4.6) — if the address resolver's
classification table ever changes, existing quotes keep the zone they
were generated with.

### 4.3 Shipping Cost Formula

Shipping is calculated per quote based on **delivery zone** (now resolved
automatically per §4.3.0, never chosen manually) and **total shipment
weight** (`Σ weight_per_unit_kg × quantity` across all line items).

| Zone | Definition | Base Cost | Additional Cost |
|---|---|---|---|
| Zone A | Same state as dispatch warehouse | ₹500 | + ₹2 / kg above 100 kg |
| Zone B | Neighboring states (regional) | ₹1,000 | + ₹3 / kg above 100 kg |
| Zone C | Rest of India (national) | ₹1,800 | + ₹5 / kg above 100 kg |

```
Shipping Cost = Base Cost (by zone)
              + max(0, Total Weight Kg − 100) × Additional Cost Per Kg (by zone)
```

#### 4.3.1 Free Shipping Threshold

If **Discounted Subtotal ≥ ₹100,000**, Shipping Cost is waived (set to ₹0),
regardless of zone or weight.

### 4.4 Worked Example

> Material: Accelerator CBS, Unit Price ₹310/kg, Quantity: 600 kg, Zone B
> (auto-resolved from a verified Gujarat address per §4.3.0 — shown here
> to demonstrate the formula itself), weight_per_unit_kg = 1, GST 18%
>
> - Subtotal = 310 × 600 = ₹186,000
> - Quantity 600 → tier "500–999" → 12% discount → Discount = ₹22,320
> - Discounted Subtotal = 186,000 − 22,320 = ₹163,680
> - GST (18%) = 163,680 × 0.18 = ₹29,462.40
> - Discounted Subtotal ≥ ₹100,000 → shipping WAIVED (see §4.3.1)
> - **Final Total = 163,680 + 29,462.40 + 0 = ₹193,142.40**

### 4.5 Minimum Order Quantity (MOQ)

Each material defines a `min_order_qty`. Quotes for a quantity below MOQ are
rejected by the `generateQuote` tool with a clear message — the assistant
should relay this and suggest ordering at least the MOQ.

### 4.6 Quotation Validity

Every generated quotation is valid for **7 calendar days** from generation.
After expiry, prices must be re-quoted (since material prices and stock may
have changed) — an expired quote can never be converted directly into an
order.

---

## 5. Payment Terms (Prototype Simulation)

- Payment model: **100% advance payment** before order confirmation.
- In this prototype, payment is **simulated** — no real payment gateway is
  integrated. The `createOrder` tool simulates a successful payment
  confirmation step and proceeds as if payment cleared instantly.
- No partial payments or credit terms are supported in the prototype.

---

## 6. Inventory & Reservation Policy

| Stage | Inventory Effect | Duration |
|---|---|---|
| Quote generated | No inventory effect (informational only) | Quote valid 7 days |
| Customer accepts quote, order created | Stock moved from `available_stock` to `reserved_stock` | Held for 24 hours pending payment confirmation |
| Payment confirmed (simulated) | Reservation becomes a confirmed allocation against the order | Until order is shipped/delivered/cancelled |
| Payment not confirmed within 24 hours | Reservation automatically released back to `available_stock` | N/A |
| Order cancelled | Reserved stock released back to `available_stock` | Immediate |

`available_stock = total_stock − reserved_stock`. The `checkInventory` tool
must always report `available_stock`, never `total_stock`, when answering
"can you fulfill X quantity?"

---

## 7. Order Lifecycle & Tracking Status Definitions

Tracking status is **always** read live from the `orders` table — never from
RAG or LLM memory. Statuses progress in this order:

| Status | Meaning | Typical Duration |
|---|---|---|
| Order Received | Order created, payment confirmed, stock reserved | Instant |
| Processing | Order verified by warehouse team, picking started | 0–1 business day |
| Packing | Materials packed and prepared for dispatch | 0–1 business day |
| Shipped | Order handed to logistics partner, in transit | 1–4 business days (zone-dependent) |
| Out For Delivery | With last-mile courier for final delivery | Same day |
| Delivered | Customer has received the order | Terminal status |

A tracking number format: `ORN-` + 10-digit numeric sequence (e.g.
`ORN-0001234567`), generated when the order moves to "Order Received".

---

## 8. Escalation to Human Agent

The AI assistant must hand off to a human sales rep (and say so explicitly to
the customer) when:

- The customer requests **custom pricing** or negotiated rates outside the
  discount tiers in §4.2.
- The customer requests **credit / deferred payment** terms.
- Order quantity exceeds **5,000 units** in a single line item (large
  enterprise deal — requires manual review).
- The customer disputes a delivered order or requests a **return/refund**.
- The customer expresses strong dissatisfaction or asks for a manager twice
  in the same conversation.
- A requested specification or certification cannot be matched to any
  catalog item or document in RAG.

---

## 9. Feedback Categories (On Quote Rejection)

When a customer rejects a quotation, the assistant must capture exactly one
primary reason (free-text comment optional in addition):

1. **Price too high**
2. **Delivery time** (too slow / zone not serviceable in required time)
3. **Specification mismatch** (grade/size/certification doesn't meet need)
4. **Other** (captured via free-text comment)

All feedback is stored via `submitFeedback` against the quote ID, material,
quantity, and quoted total, for later analytics in the admin dashboard.

---

## 10. Material Certification & Documentation Requirements

Depending on category, materials may require:

- **MSDS (Material Safety Data Sheet)** — required for every chemical grade,
  covers hazard classification, handling, and storage
- **TDS (Technical Data Sheet)** — chemical assay/purity, physical form,
  recommended dosage, and compatibility notes per grade
- **ISO 9001:2015** — manufacturing quality management compliance
- **REACH / regulatory compliance statement** — provided on request for
  export-bound orders
- **Batch / Certificate of Analysis (CoA)** — per-batch test results, on
  customer request

These documents are uploaded by admins (PDF) and stored in S3; their content
is chunked and embedded for RAG retrieval via `searchMaterialDocs`, so the
assistant can answer spec/certification questions accurately without
guessing.

---

## 11. Glossary

- **MOQ** — Minimum Order Quantity
- **GST** — Goods & Services Tax (India)
- **Zone A/B/C** — Shipping distance tiers, automatically resolved from a
  verified delivery address (§4.3.0), never chosen manually by the
  customer or the assistant
- **SOP** — Standard Operating Procedure
- **RAG** — Retrieval-Augmented Generation (used here only for docs/specs/
  certifications/SOP, never for prices, inventory, or order status)
