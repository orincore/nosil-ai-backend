-- Tags a chat session (LangGraph thread_id) with the email captured the
-- moment a quote or order happens in it, so "view my previous
-- conversations" has something to look up by. Sessions that never reach a
-- quote/order stay untracked here — anonymous browsing/chat is unaffected.
CREATE TABLE chat_sessions (
  session_id text PRIMARY KEY,
  email text,
  title text,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_sessions_email_idx ON chat_sessions (email);
