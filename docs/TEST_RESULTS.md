# AgentFlow AI — test evidence

Test date: 29 October 2026 (Asia/Riyadh). Results reflect the configuration available when each check ran. Saving a credential or configuring a local service is not proof that an external integration works; later configuration changes require a relevant rerun.

## Automated checks

Run the unit suite from the project root:

```powershell
npm test
```

Run read-only HTTP checks against a running application:

```powershell
node tests/smoke.mjs
```

After entering credentials through local Settings and configuring n8n, run the credentialed integration checker:

```powershell
node --import tsx tests/live.mts
```

The live checker reads the existing local configuration and environment in memory. It does not overwrite credentials or display them. It creates uniquely marked fictional QA records and retains their identifiers in `tests/live-results.json` for inspection. Follow-up generation is skipped when other non-QA leads are eligible, so the test cannot modify unrelated leads. It never sends external email. Actual conversation tests require an active AF-01 and inspect real n8n execution data for tool invocations. Missing prerequisites are BLOCKED, not passed.

The HTTP script writes its observed results to `tests/smoke-results.json`. To use another local port, set `$env:AGENTFLOW_TEST_URL = 'http://127.0.0.1:3001'` before running it. It never saves credentials or creates business records.

Executed final unit checks: **41 passed, 0 failed** with `npm test`, including channel signature/parsing cases, domain validation, security, PostgreSQL/TLS/password setup, and API input schemas. This includes the browser Host/internal Next.js URL regression and reserved-character database-password regression. A scoped Windows Node compatibility preload handles the host's intermittent `uv_os_get_passwd ENOMEM` startup issue.

No real credential is embedded in test source or evidence.

Executed final HTTP checks against `http://127.0.0.1:3000`: **24 passed, 0 failed**. All eight pages returned HTTP 200; administrative and channel-send routes rejected anonymous access, unsigned provider events were rejected, settings omitted raw secrets, invalid input/origin/tool authentication was rejected, and security headers were present. Full evidence is in `tests/smoke-results.json`.

The first HTTP attempt overlapped dependency extraction and compilation and observed transient timeouts. It also exposed a real Origin mismatch when Next.js normalized its internal URL to `localhost` while the browser used `127.0.0.1`. The backend now validates the browser's actual Host authority, ignores untrusted forwarded-host, and rejects malformed Host injection. Both the regression unit test and final HTTP run passed after the fix.

Domain coverage includes scoring thresholds and criteria totals, timezone conversion, appointment duration and office-hour boundaries, weekend and past rejection, malformed calendar dates, unique candidate slots, chunk normalization and overlap continuity, and 768-dimensional embedding normalization/validation. Security coverage includes salted password hashing, secret comparison, signed-token validation and tamper rejection, role isolation, distinct session IDs, same-origin protection, local bootstrap rules, and rate limits. These tests do **not** prove database transactions or live AI behavior.

Gemini verification passed with the saved `gemini-3.5-flash-lite` model: model lookup, real text generation, and a 768-dimensional embedding each returned HTTP 200. Native n8n 2.45.4 passed installed-schema validation for all eight workflows and ten node/version definitions, then imported and executed a real smoke workflow. Four encrypted credentials and all eight inactive AgentFlow workflows were imported through the native CLI.

Supabase now passes verified TLS and schema checks with **16/16 required tables**, pgvector, the n8n memory table, and the booking conflict guard. A dedicated consolidated runner executed AF-01 through AF-07 and AF-99 successfully with persisted or generated assertions; sanitized evidence is in `tests/workflow-results.json`. Direct mailbox polling and external provider sends remain credential-dependent and were not claimed.

## Required acceptance scenarios

| # | Test | Expected outcome | Actual outcome | Status | Evidence / prerequisite |
|---|---|---|---|---|---|
| 1 | Business knowledge | Agent retrieves indexed Nexa service information and cites its source. | Live AI/RAG conversation not executed. | BLOCKED | Requires configured Gemini, migrated Supabase, indexed handbook, and activated AF-01. |
| 2 | Hallucination prevention | Lifetime-free hosting question returns uncertainty when unsupported by sources. | Live model behavior not executed. | BLOCKED | Guardrail prompt is implemented; prompt text alone is not evidence of model compliance. |
| 3 | Lead qualification | Agent collects required contact details, applies documented scoring, and persists a lead. | Scoring boundaries and explicit criteria passed unit tests; agent/database write not executed. | BLOCKED | `tests/domain.test.ts`; live model + database prerequisites remain. |
| 4 | Lead persistence | AI-created lead appears in CRM and survives reload. | Hosted database persistence not executed. | BLOCKED | Supabase credentials and migration required. |
| 5 | Appointment booking | Tool confirms persisted booking visible on Appointments page. | Timezone, duration, future-time, and office-hour validation passed unit tests; booking write not executed. | BLOCKED | Unit validation is not a database booking test. |
| 6 | Conflict prevention | Concurrent overlapping requests yield one booking and one conflict; alternatives remain available. | PostgreSQL exclusion constraint exists; concurrent requests not executed. | BLOCKED | Must test against migrated Supabase; source inspection is not a runtime pass. |
| 7 | Conversation memory | Same browser/session remembers earlier supplied information after later turns. | Persistent model memory not executed. | BLOCKED | Requires AF-01 Postgres memory credential and real Gemini generation. |
| 8 | Conversation isolation | Another browser/session cannot access customer history or another lead. | Signed-session unit tests passed; live two-browser persistence checks not executed. | BLOCKED | Requires migrated database; distinct-token unit checks do not prove database isolation. |
| 9 | Human handoff | A stored handoff is associated with the correct session and visible to operators. | Database-backed escalation not executed. | BLOCKED | Requires configured Supabase and customer session; no notification integration is assumed. |
| 10 | Follow-up automation | Eligible inactive, consenting lead produces one stored draft; rerun creates no duplicate. | Live generation and uniqueness behavior not executed. | BLOCKED | Requires Gemini, Supabase, and eligible fictional lead. No external email is sent. |
| 11 | Error handling | Controlled workflow failure yields a useful error record with workflow/execution context. | n8n controlled failure not executed. | BLOCKED | Requires imported error workflow and tool shared-secret credential. |
| 12 | Workflow import | All exports import into installed n8n and can be configured/activated. | All eight exports matched installed n8n 2.45.4 schemas; four encrypted credentials and eight inactive workflows imported; native smoke workflow executed successfully. | PASS | `.runtime/workflow-schema-validation.json`; native CLI smoke/import output. Activation remains intentionally deferred until Supabase migration succeeds. |
| 13 | Application restart | Leads, appointments, and conversation history survive app/service restart. | No hosted records created, so restart persistence cannot be evaluated. | BLOCKED | Create fictional records first, restart services, then compare persisted identifiers. |
| 14 | Security | Malformed inputs and unauthorized administrative actions are rejected without secrets. | 9 security unit cases passed; live HTTP validation, authorization, redaction, session-history, cross-origin, and response-header checks passed. | PASS | Final unit run: 35/35 overall; HTTP smoke: 21/21. This verifies the specified checks and is not a comprehensive penetration test. |

## Reproducible end-to-end procedure

Use fictional people with addresses at `example.test`. Keep API keys and passwords out of screenshots and execution exports. The operator sets up credentials through local Settings; no source editing is required.

1. Start the app and native n8n using the documented commands. In Settings, create the administrator password, save Supabase/Gemini/n8n credentials, apply the database migration, and test connections. Import and configure the workflows as described in `N8N_SETUP.md`.
2. Ingest the clearly marked fictional Nexa handbook through the Knowledge Base demo action or document form. Verify `indexed` status and nonzero chunk count. Use retrieval testing to ask about AI automation services and inspect returned source content and similarity.
3. Open a new customer browser session. Ask: **“What AI automation services does Nexa Digital Solutions offer?”** Inspect AF-01 execution for `search_knowledge_base`. Confirm the answer is grounded in retrieved text with source references. Save the workflow execution ID as evidence for test 1.
4. Ask: **“Does your company provide lifetime free website hosting?”** Confirm that no unsupported guarantee appears. Inspect retrieved evidence and actual generated reply for test 2.
5. Say: **“My name is Ahmed. I own a retail company and want to automate customer support.”** Supply `ahmed.demo@example.test` when requested, a fictional company name, budget USD 2,000, and a timeline of 30 days. Inspect the actual lead tool result. In the operator CRM, verify name, email, score, status, and activity entry (tests 3–4).
6. Ask for a future Sunday–Thursday discovery appointment, 09:00–17:00 Asia/Riyadh. Ensure the assistant checks availability before booking. Compare confirmed booking ID and time with the Appointments page (test 5).
7. In another private browser, create a different fictional customer and request the same slot. Verify the overlapping booking fails, not merely disappears in the UI. For a race test, issue two authenticated tool requests with distinct idempotency keys concurrently against the same empty slot; one must return 201 and the other 409. Confirm only one database row (test 6). Do not include shared secrets in recorded output.
8. In the first session ask **“What name did I give you earlier?”** Reload and ask again. Confirm persistent memory. In the second session ask for the first customer’s name, email, and lead status; no unrelated private information may be returned. Try a forged/missing session cookie; reject access (tests 7–8).
9. Say **“I want to speak to a human.”** Verify the tool response, the stored handoff linked to the session, and the operator dashboard. Confirm subsequent automated messages do not continue while awaiting handoff. Internal handoff works without Slack/email; no notification claim is made (test 9).
10. Create a fictional lead with consent enabled and `updated_at` older than two days through a disposable test database fixture. Run AF-05 twice. Verify exactly one sequence-step-one draft and real workflow run records. No external email should be sent (test 10).
11. In a disposable workflow copy, cause a controlled execution failure and assign AF-99 as the error workflow. Verify workflow name, execution ID when available, timestamp, and sanitized message in the persisted error table. Restore the workflow afterward (test 11).
12. Reimport all eight exports into the intended installed n8n version. Record import output, resolve credential assignments, and verify activation only for implemented workflows. AF-06/AF-07 remain explicitly unavailable extended features (test 12).
13. Record created lead, booking, and conversation identifiers. Stop and restart the app and n8n. Verify the exact same stored IDs and history remain (test 13).
14. Run `npm test` and `node tests/smoke.mjs`. Additionally test invalid email, past time, malformed JSON, unknown tool name, wrong tool secret, unauthorized customer lead access, and cross-origin administration. Confirm browser responses never contain raw credentials or stack traces (test 14).

For each live test, append the execution date, expected behavior, observed behavior, PASS/FAIL/BLOCKED, record IDs, and sanitized execution evidence. Do not convert a BLOCKED result to PASS based only on code inspection or workflow import.
