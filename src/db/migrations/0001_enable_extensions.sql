-- Enables pgvector ahead of the Milestone 9 RAG pipeline (embeddings table).
-- Idempotent: safe to run even if already enabled via the Supabase dashboard.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
