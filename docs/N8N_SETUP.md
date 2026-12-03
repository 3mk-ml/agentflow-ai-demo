# Native Windows n8n setup

AgentFlow uses native npm n8n, never containers or WSL. The selected n8n version is **2.45.4**, whose npm engine requirement is Node >=24.0.0. The inspected machine has Node 24.15.0 and npm 11.12.1.

The exported chat model is `models/gemini-3.8-flash`. Google currently lists it as stable and recommends it for new projects; 2.5 model access is restricted to previous users. See [Google's model catalog](https://ai.google.dev/gemini-api/docs/models). Verify your project's model access when configuring the credential. No live model response is claimed without a successful authenticated execution.

## Install and start

From the project directory in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 install
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 version
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 import
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 start
```

The runner installs under `.runtime/n8n` with `--legacy-peer-deps` to avoid downloading unrelated optional integration peers, stores n8n's SQLite workflow/execution metadata and encrypted credentials under `.runtime/n8n-state`, and binds to `127.0.0.1:5678`. These directories are ignored by Git. Keep the state directory and its generated encryption key together when backing up. The application business data remains in Supabase PostgreSQL.

Open [the local n8n editor](http://127.0.0.1:5678) and complete the native owner-account setup. This is account configuration, not source-code editing. Create a restricted n8n API key in the editor's API settings and enter it through AgentFlow's local Settings form if execution monitoring is required. API endpoints supported by this version are under `/api/v1`.

## Credentials

After entering the real Gemini key and Supabase database URL in AgentFlow Settings, the agent can configure native n8n without manual credential wiring:

```powershell
node --experimental-strip-types scripts/configure-n8n.ts
```

The script reads the existing server-only configuration, checks the installed credential field schemas, creates matching encrypted n8n credentials with fixed IDs, synchronizes the selected Gemini model into workflow exports, and imports the eight inactive workflows. A Windows ACL restricts the temporary credential-import directory to the current account **before** writing any secret data; the temporary file is removed immediately after import. It never prints credential values. Run it under the Windows account that owns this project so it can enter the ACL-protected directory. Missing account keys are reported as blocked. Workflow activation and an actual live execution remain separate verification steps.

If automatic setup is blocked by owner-account configuration, complete that account setup in the local n8n editor and rerun. The following describes the equivalent credential configuration for diagnosis:

Create the following credentials in n8n, then select them in the relevant imported nodes:

| Credential name | Type | Used for |
| --- | --- | --- |
| AgentFlow Gemini | Google Gemini (PaLM) API | AI Agent chat model; Gemini API key |
| AgentFlow Postgres | Postgres | Persistent conversation memory; Supabase connection credentials with SSL |
| AgentFlow internal API | HTTP Header Auth | Header name `x-agentflow-secret`; value must match the application's n8n tool secret |
| AgentFlow chat webhook | HTTP Header Auth | Header name `x-agentflow-webhook`; value must match the application's n8n webhook secret |

The credential names are references only. Exported JSON contains no secret values. Use the database's pooled Supabase connection on networks without IPv6. Enable SSL and certificate verification in the Postgres credential; do not enable an option that allows unauthorized certificates. If a project CA is not trusted by the native runtime, supply the trusted Supabase CA through `NODE_EXTRA_CA_CERTS` before launching n8n. The migration precreates `public.n8n_chat_histories` with RLS enabled and anonymous/authenticated Data API grants revoked. The memory credential must be a privileged database role authorized to read/write that table, such as the Supabase database owner or an explicitly configured dedicated role. AI tools never receive database credentials.

## Workflows and activation

The `workflows` directory contains one JSON file per workflow. Imports are inactive by design. Set credentials on each node before activation. The core customer webhook is `/webhook/agentflow/chat`. AgentFlow must use the **production** webhook URL, not `/webhook-test/`, after activating the workflow.

The trusted Next.js backend validates and signs the customer session before calling the authenticated n8n webhook. Tools get the session ID from the webhook's original input, never from AI-generated tool arguments. Tool HTTP requests use `http://127.0.0.1:3000`; if the application port changes, change the HTTP Request node URLs through the n8n editor.

All company-specific answers must call vector knowledge retrieval. Ingest the fictional business knowledge through the application's Knowledge Base page after database and Gemini setup. An empty index produces an honest inability to confirm the answer.

Workflow names follow AF-01 through AF-07, plus AF-99. AF-02, AF-03 and AF-04 are authenticated standalone webhook workflows that share the same backend services as AI tools. AF-04 receives per-channel Slack/WhatsApp delivery results from the backend; each channel must be configured and explicitly enabled in AgentFlow Settings. AF-05 runs on a business-morning schedule and an authenticated operator webhook; it stores drafts and never sends email. AF-06 accepts authenticated email payloads, uses Gemini to classify/route them, and stores a draft reply. AF-07 accepts authenticated invoice/general-document text, extracts only explicit fields, and stores the structured result. Direct mailbox ingestion and binary OCR remain separate credentialed extensions. AF-99 is an Error Trigger workflow with an authenticated controlled-test path; it persists structured failures through the internal API.

## Verification

```powershell
node scripts/validate-workflows.mjs
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 import
powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 export
```

The validator inspects the locally installed package node descriptions and exported connection types. Import/export verifies the CLI accepts the workflows, but does not prove external credentials work. A live customer conversation additionally needs Gemini, Supabase, webhook authentication, and activated workflow configuration.

After configuring the application, run the knowledge, lead, booking, conversation isolation, handoff, and follow-up cases from `docs/TEST_RESULTS.md`. Inspect the matching n8n execution in the editor. Keep n8n's credentials and execution data private; never expose port 5678 publicly without HTTPS and access controls.

## Troubleshooting

An npm ECONNRESET or registry timeout is an installation/network failure, not a successful setup. Retry with approved network access. A missing Gemini credential, database credential, or HTTP Header credential prevents that workflow from running. A 401 indicates mismatched webhook/tool secret. A 404 on the production webhook usually means AF-01 is inactive. Use the editor's execution details and AgentFlow's Executions page for errors; do not substitute fabricated responses.
