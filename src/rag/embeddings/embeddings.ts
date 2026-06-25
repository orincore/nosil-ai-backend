import { OpenAIEmbeddings } from "@langchain/openai";
import { env } from "@/config/env";

const embeddingsClient = new OpenAIEmbeddings({
  apiKey: env.OPENAI_API_KEY,
  model: env.EMBEDDING_MODEL,
});

export async function embedText(text: string): Promise<number[]> {
  return embeddingsClient.embedQuery(text);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  return embeddingsClient.embedDocuments(texts);
}

/** pgvector literal format the `pg` driver can cast with `::vector`. */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}
