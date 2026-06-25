import jwt from "jsonwebtoken";
import { env } from "@/config/env";

export interface AdminTokenPayload {
  sub: string;
  email: string;
}

export function signAdminToken(payload: AdminTokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] });
}

export function verifyAdminToken(token: string): AdminTokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as AdminTokenPayload;
}

export interface HistoryTokenPayload {
  purpose: "conversation-history";
  email: string;
}

/**
 * Issued only after the dummy OTP is verified. Scoped narrowly (short
 * expiry + a "purpose" claim) so it can never be mistaken for or misused
 * as an admin token, even though it reuses the same signing secret.
 */
export function signHistoryToken(email: string): string {
  return jwt.sign({ purpose: "conversation-history", email } satisfies HistoryTokenPayload, env.JWT_SECRET, {
    expiresIn: "20m",
  });
}

export function verifyHistoryToken(token: string): HistoryTokenPayload {
  const payload = jwt.verify(token, env.JWT_SECRET) as HistoryTokenPayload;
  if (payload.purpose !== "conversation-history") {
    throw new Error("Not a conversation-history token");
  }
  return payload;
}

export interface OrderDetailsUpdateTokenPayload {
  purpose: "order-details-update";
  trackingNumber: string;
}

/**
 * Issued only after the dummy OTP is verified AND the submitted email
 * matched the order's registered email — without that second check,
 * anyone who knows/guesses a tracking number could update someone else's
 * order. Covers both contact details (name/email/phone) and delivery
 * address changes — both need the same proof of ownership, so they share
 * one token rather than duplicating this flow per field group. Scoped to
 * one tracking number, short-lived, same convention as signHistoryToken.
 */
export function signOrderDetailsUpdateToken(trackingNumber: string): string {
  return jwt.sign(
    { purpose: "order-details-update", trackingNumber } satisfies OrderDetailsUpdateTokenPayload,
    env.JWT_SECRET,
    { expiresIn: "20m" },
  );
}

export function verifyOrderDetailsUpdateToken(token: string): OrderDetailsUpdateTokenPayload {
  const payload = jwt.verify(token, env.JWT_SECRET) as OrderDetailsUpdateTokenPayload;
  if (payload.purpose !== "order-details-update") {
    throw new Error("Not an order-details-update token");
  }
  return payload;
}
