-- RAG knowledge base. Scope per knowledge-base doc: RAG is used ONLY for
-- product docs/specs/certifications (source_type = 'material_doc') and
-- sales SOP knowledge (source_type = 'sales_sop'). Never for inventory,
-- pricing, order/tracking status — those stay live DB queries.
CREATE TABLE document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('sales_sop', 'material_doc')),
  material_id uuid REFERENCES materials(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL,
  chunk_index integer NOT NULL DEFAULT 0,
  embedding vector(1536) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT material_doc_requires_material_id
    CHECK (source_type != 'material_doc' OR material_id IS NOT NULL)
);

CREATE INDEX document_chunks_material_id_idx ON document_chunks (material_id);
CREATE INDEX document_chunks_source_type_idx ON document_chunks (source_type);
CREATE INDEX document_chunks_embedding_idx ON document_chunks
  USING hnsw (embedding vector_cosine_ops);

CREATE TRIGGER document_chunks_set_updated_at
  BEFORE UPDATE ON document_chunks
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
