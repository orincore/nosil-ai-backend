export type FeedbackReason = "price_too_high" | "delivery_time" | "specification_mismatch" | "other";

export interface FeedbackRecord {
  id: string;
  reason: FeedbackReason;
  comment: string | null;
  quoteId: string | null;
  materialId: string | null;
  materialName: string | null;
  quantity: number | null;
  quotedTotal: number | null;
  createdAt: string;
}
