import { readFileSync } from "node:fs";
import path from "node:path";
import { pool } from "@/config/db";
import { embedTexts, toVectorLiteral } from "@/rag/embeddings/embeddings";
import { chunkMarkdown } from "@/rag/ingestion/chunkMarkdown";
import { logger } from "@/utils/logger";

const SOP_DOC_PATH = path.join(
  __dirname,
  "..",
  "knowledge-base",
  "sales-sop-and-pricing-policy.md",
);

/**
 * Full re-ingestion: wipes existing sales_sop chunks and re-embeds the
 * current doc from disk. Run this after editing the knowledge-base doc —
 * see the doc's own header note: "update this doc, then the code, then
 * re-ingest" so RAG never serves stale policy.
 */
export async function ingestSalesSop(): Promise<number> {
  const markdown = readFileSync(SOP_DOC_PATH, "utf-8");
  const chunks = chunkMarkdown(markdown);

  if (chunks.length === 0) {
    logger.warn("Sales SOP doc produced no chunks — nothing to ingest.");
    return 0;
  }

  const embeddings = await embedTexts(chunks.map((c) => c.content));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM document_chunks WHERE source_type = 'sales_sop'");

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const embedding = embeddings[i];
      if (!chunk || !embedding) continue;

      await client.query(
        `INSERT INTO document_chunks (source_type, material_id, title, content, chunk_index, embedding)
         VALUES ('sales_sop', NULL, $1, $2, $3, $4::vector)`,
        [chunk.title, chunk.content, i, toVectorLiteral(embedding)],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  logger.info(`Ingested ${chunks.length} sales SOP chunks.`);
  return chunks.length;
}

if (require.main === module) {
  ingestSalesSop()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
