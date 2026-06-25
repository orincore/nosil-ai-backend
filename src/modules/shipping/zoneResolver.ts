/**
 * Deterministic state -> {zone, nearest warehouse} resolution — knowledge-
 * base doc §4.3.0. No LLM, no I/O. Mirrors pricingEngine.ts: a pure,
 * unit-tested function the LLM never computes itself.
 *
 * We operate two dispatch warehouses (Mumbai, Maharashtra and Delhi, NCT —
 * see WAREHOUSE_MUMBAI_LOCATION/WAREHOUSE_DELHI_LOCATION in .env). Zone is
 * a simplified state-level classification, not real-time route distance:
 * Zone A = same state as a warehouse, Zone B = a state bordering one,
 * Zone C = everywhere else. For Zone C, "nearest warehouse" is a rough
 * West/South-vs-North/East split, not GPS distance — it only affects which
 * warehouse is reported as dispatching the order, not the shipping cost
 * (Zone C shipping is a flat formula regardless of which warehouse).
 */
import type { Zone } from "@/modules/quotation/pricingEngine";
import type { Warehouse } from "@/modules/shipping/shipping.types";

export const MUMBAI_STATE = "Maharashtra";
export const DELHI_STATE = "Delhi";

const MUMBAI_NEIGHBOR_STATES = ["Gujarat", "Madhya Pradesh", "Chhattisgarh", "Telangana", "Karnataka", "Goa"];

const DELHI_NEIGHBOR_STATES = ["Haryana", "Uttar Pradesh", "Punjab", "Rajasthan"];

/** Zone C only — rough geographic split of every other state/UT to whichever warehouse is the more sensible dispatch point. */
const ZONE_C_NEAREST_MUMBAI = [
  "Andhra Pradesh",
  "Tamil Nadu",
  "Kerala",
  "Puducherry",
  "Lakshadweep",
  "Dadra and Nagar Haveli and Daman and Diu",
];

const ZONE_C_NEAREST_DELHI = [
  "Bihar",
  "Jharkhand",
  "West Bengal",
  "Odisha",
  "Assam",
  "Arunachal Pradesh",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Sikkim",
  "Tripura",
  "Himachal Pradesh",
  "Uttarakhand",
  "Jammu and Kashmir",
  "Ladakh",
  "Chandigarh",
  "Andaman and Nicobar Islands",
];

function normalize(state: string): string {
  return state.trim().toLowerCase();
}

function matchesAny(state: string, list: string[]): boolean {
  const normalized = normalize(state);
  return list.some((s) => normalize(s) === normalized);
}

export interface ZoneResolution {
  zone: Zone;
  nearestWarehouse: Warehouse;
}

export function resolveZoneForState(state: string): ZoneResolution {
  if (matchesAny(state, [MUMBAI_STATE])) return { zone: "A", nearestWarehouse: "Mumbai" };
  if (matchesAny(state, [DELHI_STATE])) return { zone: "A", nearestWarehouse: "Delhi" };
  if (matchesAny(state, MUMBAI_NEIGHBOR_STATES)) return { zone: "B", nearestWarehouse: "Mumbai" };
  if (matchesAny(state, DELHI_NEIGHBOR_STATES)) return { zone: "B", nearestWarehouse: "Delhi" };
  if (matchesAny(state, ZONE_C_NEAREST_MUMBAI)) return { zone: "C", nearestWarehouse: "Mumbai" };
  if (matchesAny(state, ZONE_C_NEAREST_DELHI)) return { zone: "C", nearestWarehouse: "Delhi" };
  // Unrecognized/unlisted state name — default to the flat Zone C rate
  // rather than failing the quote outright; Delhi is the arbitrary but
  // consistent default warehouse for this fallback case.
  return { zone: "C", nearestWarehouse: "Delhi" };
}
