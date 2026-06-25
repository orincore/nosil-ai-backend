export interface MarkdownChunk {
  title: string;
  content: string;
}

/**
 * Splits on level-2 ("## ") headers — the knowledge-base doc's main
 * sections are already semantically coherent units (Pricing Formula,
 * Inventory Policy, etc.), so header-based splitting needs no further
 * size-based splitting at this doc's scale.
 */
export function chunkMarkdown(markdown: string): MarkdownChunk[] {
  const lines = markdown.split("\n");
  const chunks: MarkdownChunk[] = [];

  let currentTitle = "Preamble";
  let currentLines: string[] = [];

  function flush() {
    const content = currentLines.join("\n").trim();
    if (content) chunks.push({ title: currentTitle, content });
  }

  for (const line of lines) {
    if (line.startsWith("## ")) {
      flush();
      currentTitle = line.replace(/^##\s+/, "").trim();
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return chunks.filter((chunk) => chunk.content.length > 0);
}
