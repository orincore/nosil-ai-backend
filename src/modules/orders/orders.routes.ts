import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "@/middleware/requireAuth";
import { requireOrderDetailsUpdateAuth } from "@/middleware/requireOrderDetailsUpdateAuth";
import {
  confirmPaymentHandler,
  createOrderHandler,
  getOrderByTrackingNumberHandler,
  getOrderHandler,
  listOrdersHandler,
  requestOrderDetailsUpdateOtpHandler,
  updateOrderDetailsHandler,
  updateOrderStatusHandler,
  verifyOrderDetailsUpdateOtpHandler,
} from "@/modules/orders/orders.controller";

// OTP is a fixed dummy value in this demo (123456) — still rate-limited so
// it can't be hammered to brute-force the email-match check, same
// convention as conversationHistory's otpLimiter.
const orderDetailsUpdateOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many attempts. Try again in a few minutes." } },
});

export const ordersRouter = Router();

// Admin-only — order management list (Milestone 14).
ordersRouter.get("/", requireAuth, listOrdersHandler);

// Public — customers create/view their own orders without an account, and
// track by tracking number (knowledge-base doc §7).
ordersRouter.post("/", createOrderHandler);
ordersRouter.get("/tracking/:trackingNumber", getOrderByTrackingNumberHandler);
ordersRouter.get("/:id", getOrderHandler);

// Public — the dummy payment gateway step. A real gateway would call this
// via a server-to-server webhook with its own auth; since this is
// simulated, the customer's own browser triggers it by picking an outcome.
ordersRouter.post("/:id/confirm-payment", confirmPaymentHandler);

// Public, but identity-gated — changing an order's contact details
// (name/email/phone) and/or delivery address requires proving you know
// the order's registered email (dummy OTP, same demo convention as
// conversation-history lookup) before a token is issued. The LLM never
// has a path to mutate these directly; only these REST endpoints, called
// by the verified UI panel, can.
ordersRouter.post(
  "/:trackingNumber/request-details-update-otp",
  orderDetailsUpdateOtpLimiter,
  requestOrderDetailsUpdateOtpHandler,
);
ordersRouter.post(
  "/:trackingNumber/verify-details-update-otp",
  orderDetailsUpdateOtpLimiter,
  verifyOrderDetailsUpdateOtpHandler,
);
ordersRouter.patch("/:trackingNumber/details", requireOrderDetailsUpdateAuth, updateOrderDetailsHandler);

// Admin-only — status lifecycle.
ordersRouter.patch("/:id/status", requireAuth, updateOrderStatusHandler);
