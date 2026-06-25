import type { AdminTokenPayload } from "@/utils/jwt";

declare global {
  namespace Express {
    interface Request {
      admin?: AdminTokenPayload;
      historyEmail?: string;
      orderDetailsUpdateTrackingNumber?: string;
    }
  }
}

export {};
