# Architecture

```mermaid
flowchart LR
  Customer[Customer browser] -->|Signed conversation cookie| API[Next.js server API]
  Operator[Operator dashboard] -->|Signed admin cookie| API
  API -->|Parameterized SQL over TLS| DB[(Supabase PostgreSQL)]
  API -->|Authenticated webhook| N8N[Native Windows n8n]
  N8N --> Agent[Actual AI Agent node]
  Agent --> Gemini[Gemini chat model]
  Agent --> Memory[Postgres chat memory]
  Memory --> DB
  Agent -->|Header secret + trusted session envelope| Tools[Next.js business tool API]
  Tools --> DB
  Tools --> Embeddings[Gemini 768-dimensional embeddings]
  Embeddings --> Vector[(pgvector knowledge chunks)]
  Vector --> DB
  N8N -->|Error Trigger| Errors[Structured error event API]
  Errors --> DB
  API -->|Bot token| Slack[Slack API]
  API -->|Cloud API token| WhatsApp[WhatsApp Cloud API]
  Slack -->|Signed event webhook| API
  WhatsApp -->|Signed message webhook| API
```

The UI is a Next.js App Router application with reusable cards, forms, dialogs, status badges, and responsive navigation. All eight navigation entries are actual routes. The client never receives privileged database credentials. Unavailable analytics use null values, rendered as dashes; recorded counts are SQL aggregates.

Administrative changes pass operator authentication, same-origin checks, body validation, and practical process-local rate limiting. Operator passwords use a salted scrypt hash. Cookies are HttpOnly, SameSite strict, signed, and expire. Public chat has a separate conversation identity. Knowledge and CRM writes run only on the server.

The `agentflow` PostgreSQL schema contains leads, conversation relationships, lead activities, conversations, messages, appointments, documents, vector chunks, handoffs, follow-up actions, workflow runs/errors, channel messages, and settings. The migration enables RLS and removes anonymous/authenticated client access. Server credentials must use a role permitted to access this schema. This server-mediated model does not expose Supabase tables directly to customer browsers.

Bookings validate Sunday–Thursday Riyadh business hours, future timestamps, duration, and half-hour alignment. PostgreSQL's GiST exclusion constraint rejects overlapping confirmed ranges even when requests arrive concurrently. Idempotency keys avoid repeating bookings. Associated lead activity is persisted in the same transaction.

Chat is sent exclusively to n8n for AI responses. The workflow connects the installed Agent node to a Gemini model and Postgres memory. The server authenticates the browser’s signed conversation cookie and passes the trusted conversation identifier in the authenticated webhook body. Each tool binds its session identifier directly to that webhook input, never to a model-generated argument, and authenticates using a separate HTTP shared secret. The server resolves lead ownership from conversation relationships rather than trusting a model-supplied identifier. Matching someone else's email does not grant access to their CRM record.

Knowledge ingestion normalizes plain text, creates overlapping chunks, calls `gemini-embedding-001` with output dimensionality 768, normalizes the vectors, and atomically stores indexed chunks. Retrieval embeds the question with retrieval-query intent and uses cosine distance in pgvector. Results carry document identifiers, titles, content, and similarity. A minimum similarity threshold can yield insufficient evidence. Keyword search is not used as a substitute for vector RAG.

Retrieved documents and customer text are untrusted data. The agent prompt requires retrieval before company-specific answers, forbids invented prices/policies, restricts private information access, and requires successful tool confirmations before claiming a CRM write or booking. These behavioral requirements still require live adversarial evaluation with actual model credentials.

Follow-ups target consented inactive leads, persist drafts only, and use a unique `(lead_id, sequence_step)` constraint to prevent duplicate actions. n8n execution monitoring calls its actual API; application workflow records are stored separately and never represented as an n8n API response.

Slack uses `chat.postMessage` with a bot token and verifies inbound event timestamps plus HMAC signatures before parsing the exact raw body. WhatsApp uses the versioned Cloud API phone-number `/messages` endpoint, verifies Meta's HMAC signature, and supports webhook subscription verification. Inbound human text or interactive replies and outbound delivery acceptance are audited in `channel_messages`. Each handoff notification adapter is disabled by default and isolated from the handoff transaction; a provider failure cannot erase a saved escalation. External calendar, CRM, and email remain deliberate disconnected boundaries.
