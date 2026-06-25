import { pool } from "@/config/db";
import { embedText, toVectorLiteral } from "@/rag/embeddings/embeddings";

export interface RetrievedChunk {
  title: string;
  content: string;
  similarity: number;
}

interface RetrieveOptions {
  sourceType: "sales_sop" | "material_doc";
  limit?: number;
  materialId?: string;
}

/**
 * Cosine similarity search over document_chunks, scoped to one RAG
 * namespace at a time (sales_sop vs material_doc) — these never mix, per
 * the knowledge-base doc's RAG scope rules.
 */
export async function retrieve(query: string, options: RetrieveOptions): Promise<RetrievedChunk[]> {
  const { sourceType, limit = 4, materialId } = options;
  const queryEmbedding = toVectorLiteral(await embedText(query));

  const params: unknown[] = [queryEmbedding, sourceType];
  let materialFilter = "";
  if (materialId) {
    params.push(materialId);
    materialFilter = `AND material_id = $${params.length}`;
  }
  params.push(limit);

  const result = await pool.query<{ title: string; content: string; similarity: number }>(
    `SELECT title, content, 1 - (embedding <=> $1::vector) AS similarity
     FROM document_chunks
     WHERE source_type = $2 ${materialFilter}
     ORDER BY embedding <=> $1::vector
     LIMIT $${params.length}`,
    params,
  );

  return result.rows;
}
