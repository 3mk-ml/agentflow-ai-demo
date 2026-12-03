# Troubleshooting

| Symptom | Check and resolution |
| --- | --- |
| npm cannot write its cache | The sandbox may require approval for the standard npm cache. Retry with approved permissions. Do not install unrelated software. |
| n8n installation takes a long time | n8n has a large dependency graph. Keep its installation separate under `.runtime/n8n`; inspect the current installer output before restarting. |
| n8n is unavailable | Start the native runner in a separate PowerShell window. Visit `http://127.0.0.1:5678/healthz`. Confirm the configured base URL and port. |
| Next.js port is occupied | Close only the process you own or run `npm run dev -- --port 3001`; update the app URL in the workflow configuration accordingly. |
| Gemini request fails | Verify the API key, enabled model, regional availability, quota, and billing in Google AI Studio. Check model names in both AgentFlow and n8n. Errors remain explicit; no fake fallback reply is generated. |
| Supabase cannot connect | Use the IPv4-compatible session pooler string and correct project/password. URL-encode reserved characters in a connection password. Check that the project is active and database SSL is enabled. |
| Database connected but tables unavailable | Save the connection string, sign in, then apply the migration using Settings. The database account needs extension/schema privileges. A database connection alone is not a completed migration. |
| Migration fails | Inspect the safe error, verify permissions for `vector`, `pgcrypto`, and `btree_gist`, and ensure the provided database is the intended project. The migration is project scoped and uses `agentflow`. |
| Webhook returns 401 | Set matching Header Auth credentials on the n8n webhook and AgentFlow `n8nWebhookSecret`. Use the production webhook after workflow activation. |
| Tool returns 401/403 | Match the tool Header Auth credential and AgentFlow `toolSecret`. Preserve the trusted webhook-session expressions in the workflow. Do not substitute a model-supplied conversation identifier. |
| n8n execution monitor errors | Configure an n8n API key with access to the imported project/workflows. The public health endpoint does not verify API-key permissions. |
| AI node cannot access Postgres memory | Set the Postgres credential in n8n using your Supabase connection details, enable TLS, and ensure its role can create/use the memory table. |
| Knowledge indexing fails | Confirm Gemini embedding access and database migration. The schema expects exactly 768 dimensions. Retry failed documents after fixing credentials; remove the failed entry if replacing it. |
| Retrieval returns no evidence | Index the fictional handbook or relevant business text. Ensure the knowledge status is indexed. A low similarity result should produce uncertainty, not a fabricated business answer. |
| Appointment rejected | Check Riyadh time, Sunday–Thursday, 09:00–17:00, future date, half-hour start alignment, and existing overlapping bookings. Consultation/technical calls require 60 minutes. |
| Signed out after eight hours | Sign in again with the administrator password. Cookie expiry is intentional. |
| Slack diagnostics fail | Verify the bot token has `chat:write`, the target is a channel ID rather than its display name, and the bot belongs to that channel. Add the Slack app signing secret separately for inbound events. |
| WhatsApp diagnostics or send fails | Enter a currently supported Graph API version, phone-number ID, and token with `whatsapp_business_messaging`. The recipient must be opted in, and free-form text remains subject to Meta's conversation-window rules. |
| Provider webhook is never called | Slack and Meta cannot reach `127.0.0.1`. Expose the app through an authorized public HTTPS deployment or tunnel, append the callback path shown in Settings, and keep signature verification enabled. |
| Credentials appear saved but diagnostics disagree | Environment variables override local settings. Check the launching shell’s environment without printing secrets into logs. |

Do not paste API keys or raw database connection strings into support messages. `.agentflow/`, `.runtime/`, and `.env*` are excluded from source control. On Windows, restrict these directories to your own OS account; POSIX owner-only mode flags do not provide the same guarantees as a Windows ACL.
