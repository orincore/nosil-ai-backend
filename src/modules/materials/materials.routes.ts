import { Router } from "express";
import { requireAuth } from "@/middleware/requireAuth";
import {
  createMaterialHandler,
  deleteMaterialHandler,
  getMaterialHandler,
  listMaterialsHandler,
  updateMaterialHandler,
} from "@/modules/materials/materials.controller";

export const materialsRouter = Router();

// Public reads — the chat agent and storefront need to browse the catalog.
materialsRouter.get("/", listMaterialsHandler);
materialsRouter.get("/:id", getMaterialHandler);

// Admin-only writes.
materialsRouter.post("/", requireAuth, createMaterialHandler);
materialsRouter.put("/:id", requireAuth, updateMaterialHandler);
materialsRouter.delete("/:id", requireAuth, deleteMaterialHandler);
