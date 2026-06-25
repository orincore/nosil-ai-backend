export type LeadFollowUpStatus = "open" | "contacted" | "resolved";

export interface LeadMaterialSummary {
  materialName: string;
  gradeCode: string | null;
  quantity: number;
  unit: string;
}

/** A quote that never converted into an order and has gone quiet — surfaced
 * to the admin Leads page so the sales team can follow up and try to
 * retain the customer. Derived entirely from `quotes` (+ `chat_sessions`
 * for last activity); there's no separate "lead" table. */
export interface LeadRecord {
  id: string;
  quoteNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  materials: LeadMaterialSummary[];
  finalTotal: number;
  quoteCreatedAt: string;
  lastActivityAt: string;
  followUpStatus: LeadFollowUpStatus;
  followUpNote: string | null;
}
