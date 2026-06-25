import { Router } from "express";
import { requireAuth } from "@/middleware/requireAuth";
import {
  adjustStockHandler,
  listInventoryHandler,
  receiveStockHandler,
  releaseStockHandler,
  reserveStockHandler,
} from "@/modules/inventory/inventory.controller";

export const inventoryRouter = Router();

// Inventory operations are staff-only — not part of the public catalog API.
inventoryRouter.use(requireAuth);

inventoryRouter.get("/", listInventoryHandler);
inventoryRouter.post("/:id/receive", receiveStockHandler);
inventoryRouter.put("/:id/stock", adjustStockHandler);
inventoryRouter.post("/:id/reserve", reserveStockHandler);
inventoryRouter.post("/:id/release", releaseStockHandler);
