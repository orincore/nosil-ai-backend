import type { Zone } from "@/modules/quotation/pricingEngine";

export type Warehouse = "Mumbai" | "Delhi";

export interface VerifiedAddress {
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  zone: Zone;
  nearestWarehouse: Warehouse;
}
