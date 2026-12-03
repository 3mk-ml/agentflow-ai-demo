BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA IF NOT EXISTS agentflow;
SET LOCAL search_path = agentflow, public, extensions;

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','handoff','closed')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), processing_until timestamptz
);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS processing_until timestamptz;
CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL, phone text, company text,
  service_interest text, budget numeric CHECK(budget >= 0), timeline text, consent boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'operator', score integer NOT NULL DEFAULT 0 CHECK(score BETWEEN 0 AND 100),
  qualification_status text NOT NULL DEFAULT 'unqualified' CHECK(qualification_status IN ('unqualified','qualified')),
  lifecycle_stage text NOT NULL DEFAULT 'new' CHECK(lifecycle_stage IN ('new','contacted','qualified','won','lost')),
  scoring_details jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT normalized_email CHECK(email = lower(trim(email)))
);
CREATE UNIQUE INDEX IF NOT EXISTS leads_email_unique ON leads(email);
CREATE TABLE IF NOT EXISTS conversation_leads (
  conversation_id uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
  type text NOT NULL, description text NOT NULL, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('user','assistant','operator')), content text NOT NULL, tool_details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_session_index ON messages(conversation_id, created_at);
CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid NOT NULL REFERENCES leads(id),
  conversation_id uuid REFERENCES conversations(id), type text NOT NULL CHECK(type IN ('discovery','consultation','technical')),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','cancelled','completed')),
  idempotency_key text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), CHECK(ends_at > starts_at),
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE(status='confirmed')
);
CREATE TABLE IF NOT EXISTS knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, content text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','indexing','indexed','failed')),
  chunk_count integer NOT NULL DEFAULT 0, error text, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL, content text NOT NULL, embedding vector(768) NOT NULL,
  model text NOT NULL DEFAULT 'gemini-embedding-001', UNIQUE(document_id,chunk_index)
);
CREATE INDEX IF NOT EXISTS knowledge_embedding_index ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
CREATE TABLE IF NOT EXISTS agent_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES conversations(id), reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','assigned','resolved')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_handoff ON agent_handoffs(conversation_id) WHERE status IN ('pending','assigned');
CREATE TABLE IF NOT EXISTS follow_up_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid NOT NULL REFERENCES leads(id),
  sequence_step integer NOT NULL DEFAULT 1, draft text NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','sent','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(lead_id,sequence_step)
);
CREATE TABLE IF NOT EXISTS workflow_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workflow_name text NOT NULL, execution_id text,
  status text NOT NULL CHECK(status IN ('running','success','failed')), error text, retry_count integer NOT NULL DEFAULT 0,
  details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE TABLE IF NOT EXISTS workflow_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workflow_name text NOT NULL, execution_id text, message text NOT NULL,
  retryable boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS channel_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK(channel IN ('slack','whatsapp')),
  direction text NOT NULL CHECK(direction IN ('inbound','outbound')),
  external_message_id text,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  sender text, recipient text, content text NOT NULL,
  status text NOT NULL CHECK(status IN ('received','sent','accepted','delivered','read','failed')),
  payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS channel_messages_external_unique ON channel_messages(channel,external_message_id) WHERE external_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS channel_messages_created_index ON channel_messages(channel,created_at DESC);
CREATE TABLE IF NOT EXISTS email_triage_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sender text NOT NULL, subject text NOT NULL, body text NOT NULL,
  category text NOT NULL CHECK(category IN ('sales','support','billing','other')),
  urgency text NOT NULL CHECK(urgency IN ('low','normal','high')), summary text NOT NULL, draft_reply text NOT NULL,
  queue text NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','reviewed','sent','discarded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS processed_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL,
  document_type text NOT NULL CHECK(document_type IN ('invoice','general')), content text NOT NULL,
  summary text NOT NULL, extracted_fields jsonb NOT NULL DEFAULT '{}', warnings jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'processed' CHECK(status IN ('processed','reviewed','failed')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS application_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
DO $$ DECLARE record record; BEGIN
  FOR record IN SELECT tablename FROM pg_tables WHERE schemaname='agentflow' LOOP
    EXECUTE format('ALTER TABLE agentflow.%I ENABLE ROW LEVEL SECURITY', record.tablename);
    EXECUTE format('REVOKE ALL ON agentflow.%I FROM PUBLIC, anon, authenticated', record.tablename);
  END LOOP;
END $$;
REVOKE ALL ON SCHEMA agentflow FROM PUBLIC;
-- LangChain's verified Postgres-memory node creates this table in public. Precreate it
-- with RLS so Supabase's default Data API grants cannot expose customer memory.
CREATE TABLE IF NOT EXISTS public.n8n_chat_histories (
  id SERIAL PRIMARY KEY, session_id varchar(255) NOT NULL, message jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS n8n_chat_histories_session ON public.n8n_chat_histories(session_id);
ALTER TABLE public.n8n_chat_histories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.n8n_chat_histories FROM PUBLIC,anon,authenticated;
REVOKE ALL ON SEQUENCE public.n8n_chat_histories_id_seq FROM PUBLIC,anon,authenticated;
COMMIT;
