import type { FeedbackRecord } from "@/modules/feedback/feedback.types";
import type { OrderRecord } from "@/modules/orders/orders.types";
import type { QuoteRecord } from "@/modules/quotation/quotation.types";

export interface ChatRequestBody {
  sessionId: string;
  message: string;
}

export interface ChatMaterialCard {
  id: string;
  name: string;
  category: string;
  gradeCode: string | null;
  unit: string;
  unitPrice: number;
  gstRatePercent: number;
  minOrderQty: number;
  availableStock: number;
}

export interface ChatResponseBody {
  sessionId: string;
  reply: string;
  materials: ChatMaterialCard[];
  quote: QuoteRecord | null;
  order: OrderRecord | null;
  tracking: OrderRecord | null;
  feedback: FeedbackRecord | null;
  openHistoryLookup: boolean;
  requestLeadDetails: boolean;
  requestOrderDetailsUpdate: boolean;
}
