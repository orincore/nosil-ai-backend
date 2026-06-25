import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import {
  confirmOrderPayment,
  createOrder,
  getOrderById,
  getOrderByTrackingNumber,
  listOrders,
  requestOrderDetailsUpdateOtp,
  updateOrderDetails,
  updateOrderStatus,
  verifyOrderDetailsUpdateOtp,
  type OrderDetailsUpdateInput,
} from "@/modules/orders/orders.service";
import { verifyAddress } from "@/modules/shipping/addressVerification.service";

const createOrderSchema = z.object({
  quoteId: z.string().min(1),
});

const requestOrderDetailsUpdateOtpSchema = z.object({
  email: z.string().email(),
});

const verifyOrderDetailsUpdateOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().min(1),
});

const updateOrderDetailsSchema = z
  .object({
    name: z.string().min(1).optional(),
    email: z.string().email().optional(),
    phone: z.string().min(6).optional(),
    addressLine: z.string().min(1).optional(),
    city: z.string().min(1).optional(),
    pincode: z.string().min(1).optional(),
  })
  .refine(
    (data) => {
      const addressFields = [data.addressLine, data.city, data.pincode];
      const providedCount = addressFields.filter(Boolean).length;
      return providedCount === 0 || providedCount === 3;
    },
    { message: "Provide the full new address (line, city, and pincode), or none of it" },
  )
  .refine(
    (data) => Boolean(data.name || data.email || data.phone || data.addressLine),
    { message: "Provide at least one detail to update" },
  );

const confirmPaymentSchema = z.object({
  outcome: z.enum(["success", "failure"]),
});

const updateStatusSchema = z.object({
  status: z.enum([
    "Processing",
    "Packing",
    "Shipped",
    "Out For Delivery",
    "Delivered",
    "Cancelled",
  ]),
});

export async function createOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid order request", 400);
    }
    const order = await createOrder(parsed.data.quoteId);
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function listOrdersHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const orders = await listOrders();
    res.status(200).json({ orders });
  } catch (err) {
    next(err);
  }
}

export async function getOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const order = await getOrderById(req.params.id as string);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function getOrderByTrackingNumberHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const order = await getOrderByTrackingNumber(req.params.trackingNumber as string);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function confirmPaymentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = confirmPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("outcome must be 'success' or 'failure'", 400);
    }
    const order = await confirmOrderPayment(req.params.id as string, parsed.data.outcome);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function requestOrderDetailsUpdateOtpHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = requestOrderDetailsUpdateOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("A valid email is required", 400);
    }
    await requestOrderDetailsUpdateOtp(req.params.trackingNumber as string, parsed.data.email);
    res.status(200).json({ message: "OTP sent (demo: use 123456)" });
  } catch (err) {
    next(err);
  }
}

export async function verifyOrderDetailsUpdateOtpHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = verifyOrderDetailsUpdateOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("A valid email and otp are required", 400);
    }
    const token = await verifyOrderDetailsUpdateOtp(
      req.params.trackingNumber as string,
      parsed.data.email,
      parsed.data.otp,
    );
    res.status(200).json({ token });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderDetailsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const verifiedTrackingNumber = req.orderDetailsUpdateTrackingNumber;
    if (!verifiedTrackingNumber || verifiedTrackingNumber !== (req.params.trackingNumber as string).toUpperCase()) {
      throw new AppError("Invalid or expired session — please verify your details again.", 401);
    }

    const parsed = updateOrderDetailsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid update", 400);
    }

    const updates: OrderDetailsUpdateInput = {
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
    };
    if (parsed.data.addressLine && parsed.data.city && parsed.data.pincode) {
      updates.address = await verifyAddress(parsed.data.addressLine, parsed.data.city, parsed.data.pincode);
    }

    const order = await updateOrderDetails(verifiedTrackingNumber, updates);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatusHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid status", 400);
    }
    const order = await updateOrderStatus(req.params.id as string, parsed.data.status);
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}
