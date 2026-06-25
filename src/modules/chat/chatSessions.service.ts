import { pool } from "@/config/db";

export interface ChatSessionSummary {
  sessionId: string;
  title: string | null;
  startedAt: string;
  lastMessageAt: string;
}

/**
 * Customers type their email with whatever casing/whitespace they like
 * (chat input, the generateQuote/createOrder tool args) but later look it
 * up again via the OTP flow, which normalizes before signing the token —
 * normalizing on every write/read here too, so "Buyer@Example.com" and
 * "buyer@example.com " are always treated as the same identity.
 */
function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * Tags a session with the email captured at quote/order time. Title is
 * only set on first insert (the opening message of the conversation) —
 * ON CONFLICT deliberately leaves it alone so a later quote/order in the
 * same session doesn't overwrite the original preview text.
 */
export async function tagSessionEmail(
  sessionId: string,
  email: string,
  title: string | null,
): Promise<void> {
  await pool.query(
    `INSERT INTO chat_sessions (session_id, email, title)
     VALUES ($1, $2, $3)
     ON CONFLICT (session_id) DO UPDATE SET email = EXCLUDED.email, last_message_at = now()`,
    [sessionId, normalizeEmail(email), title],
  );
}

/** No-op if the session was never tagged with an email — that's expected for anonymous browsing. */
export async function touchSession(sessionId: string): Promise<void> {
  await pool.query(`UPDATE chat_sessions SET last_message_at = now() WHERE session_id = $1`, [
    sessionId,
  ]);
}

/**
 * Every session in chat_sessions got there by reaching at least one quote
 * (that's the only path tagSessionEmail is ever called from — see
 * chat.service.ts), so a "what was this about" summary can almost always
 * be built from quotes/quote_line_items instead of the raw first message
 * ("Hii" tells the customer nothing). Batched into 2 queries across all
 * sessions at once, not per-row, to stay N+1-safe.
 */
async function buildSessionSummaries(sessionIds: string[]): Promise<Map<string, string>> {
  const summaries = new Map<string, string>();
  if (sessionIds.length === 0) return summaries;

  const quotesResult = await pool.query<{ id: string; session_id: string; status: string }>(
    `SELECT id, session_id, status FROM quotes WHERE session_id = ANY($1) ORDER BY created_at DESC`,
    [sessionIds],
  );
  if (quotesResult.rows.length === 0) return summaries;

  const quoteIds = quotesResult.rows.map((row) => row.id);
  const lineItemsResult = await pool.query<{ quote_id: string; material_name: string }>(
    `SELECT quote_id, material_name FROM quote_line_items WHERE quote_id = ANY($1)`,
    [quoteIds],
  );

  const materialsByQuoteId = new Map<string, string[]>();
  for (const row of lineItemsResult.rows) {
    const list = materialsByQuoteId.get(row.quote_id) ?? [];
    list.push(row.material_name);
    materialsByQuoteId.set(row.quote_id, list);
  }

  // Rows are globally sorted newest-first, so the first time we see a given
  // session_id while iterating IS that session's most recent quote.
  const latestConvertedQuoteBySession = new Map<string, string>();
  const latestQuoteBySession = new Map<string, string>();
  for (const row of quotesResult.rows) {
    if (!latestQuoteBySession.has(row.session_id)) {
      latestQuoteBySession.set(row.session_id, row.id);
    }
    if (row.status === "converted" && !latestConvertedQuoteBySession.has(row.session_id)) {
      latestConvertedQuoteBySession.set(row.session_id, row.id);
    }
  }

  function formatMaterials(materials: string[]): string {
    if (materials.length === 0) return "a material";
    if (materials.length <= 3) return materials.join(", ");
    return `${materials.slice(0, 3).join(", ")} +${materials.length - 3} more`;
  }

  for (const sessionId of sessionIds) {
    const convertedQuoteId = latestConvertedQuoteBySession.get(sessionId);
    const quoteId = convertedQuoteId ?? latestQuoteBySession.get(sessionId);
    if (!quoteId) continue;

    const materialsText = formatMaterials(materialsByQuoteId.get(quoteId) ?? []);
    summaries.set(sessionId, convertedQuoteId ? `Ordered ${materialsText}` : `Quote for ${materialsText}`);
  }

  return summaries;
}

export async function listSessionsByEmail(email: string): Promise<ChatSessionSummary[]> {
  const result = await pool.query<{
    session_id: string;
    title: string | null;
    started_at: string;
    last_message_at: string;
  }>(
    `SELECT session_id, title, started_at, last_message_at
     FROM chat_sessions WHERE email = $1 ORDER BY last_message_at DESC`,
    [normalizeEmail(email)],
  );

  const summaries = await buildSessionSummaries(result.rows.map((row) => row.session_id));

  return result.rows.map((row) => ({
    sessionId: row.session_id,
    title: summaries.get(row.session_id) ?? row.title,
    startedAt: row.started_at,
    lastMessageAt: row.last_message_at,
  }));
}

/** Ownership check — confirms this session actually belongs to this email before any history is read. */
export async function sessionBelongsToEmail(sessionId: string, email: string): Promise<boolean> {
  const result = await pool.query("SELECT 1 FROM chat_sessions WHERE session_id = $1 AND email = $2", [
    sessionId,
    normalizeEmail(email),
  ]);
  return result.rows.length > 0;
}
