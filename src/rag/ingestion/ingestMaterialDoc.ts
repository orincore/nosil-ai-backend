import { pool } from "@/config/db";
import { embedText, toVectorLiteral } from "@/rag/embeddings/embeddings";
import { logger } from "@/utils/logger";
import type { Material } from "@/modules/materials/materials.types";

/**
 * There's no uploaded-PDF pipeline yet (that's Milestone 15 / AWS S3) — so
 * until then, each material's "document" is synthesized from its own
 * description, category, grade, and certifications. This still satisfies
 * the RAG scope (product docs/specs/certifications) and means
 * searchMaterialDocs has real content immediately rather than waiting.
 *
 * Called from materials.service.ts on create/update so a material's RAG
 * content can never drift stale from its live DB record — the freshness
 * guarantee in the knowledge-base doc applies to documents too, not just
 * price/inventory.
 */
function synthesizeMaterialDocContent(material: Material): string {
  const lines = [
    `${material.name} (${material.category}${material.gradeCode ? `, grade ${material.gradeCode}` : ""})`,
    material.description || "No description on file yet.",
    `Sold per ${material.unit}. Minimum order quantity: ${material.minOrderQty} ${material.unit}.`,
  ];

  if (material.certifications.length > 0) {
    lines.push(`Certifications: ${material.certifications.join(", ")}.`);
  }

  return lines.join("\n");
}

export async function ingestMaterialDoc(material: Material): Promise<void> {
  try {
    const content = synthesizeMaterialDocContent(material);
    const embedding = await embedText(content);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM document_chunks WHERE material_id = $1", [material.id]);
      await client.query(
        `INSERT INTO document_chunks (source_type, material_id, title, content, chunk_index, embedding)
         VALUES ('material_doc', $1, $2, $3, 0, $4::vector)`,
        [material.id, material.name, content, toVectorLiteral(embedding)],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    // Best-effort: a RAG ingestion failure must never break material CRUD.
    logger.error({ err, materialId: material.id }, "Failed to ingest material doc for RAG");
  }
}
