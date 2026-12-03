# AgentFlow AI — demo readiness

Checked on 3 December 2026, Asia/Riyadh. This report takes precedence over historical October build/test reports for the upcoming demonstration.

| Check | Observed result |
| --- | --- |
| Unit tests | PASS: 41 passed, 0 failed (`npm test`). |
| Production dependency security | Next.js updated from 16.4.3 to patched 16.4.5. `npm audit --omit=dev` reports 0 vulnerabilities in the application dependencies. This does not audit the separately installed n8n runtime. |
| Production build | PASS: `npm run build` completed successfully on patched Next.js 16.4.5. |
| Local HTTP/security checks | PASS: 24 passed, 0 failed (`node tests/smoke.mjs`), including eight application pages. |
| Gemini | PASS: model lookup, live text generation, and a 768-dimensional embedding each returned HTTP 200. |
| Local n8n | Running at `http://127.0.0.1:5678`; AgentFlow credentials and workflow definitions exist in its local state. |
| Supabase | BLOCKED: the saved session-pooler connection returned `XX000`, with a tenant/user-not-found error. The project state and connection details must be checked in the owner's Supabase dashboard. |
| n8n execution-monitor API | BLOCKED: the saved API key returned HTTP 401. Renew/configure it through the local n8n editor and AgentFlow Settings. |
| Live customer journey | BLOCKED by Supabase. A successful UI response or isolated Gemini test does not verify CRM persistence, RAG, memory, or booking. |
| Public hosted application | Not deployed by this task. GitHub contains source and documentation; localhost links work only on the operator's computer. |
| YouTube video | Must be recorded and uploaded by the presenter. No video link is invented. |

Run the [Arabic recording guide](VIDEO_GUIDE_AR.md) only after a real customer conversation, lead persistence, and booking succeed. Keep API keys, connection strings, n8n execution payloads, and private customer data out of recordings and Git.

## Reproduce the checks

```powershell
npm test
npm run build
npm start
# In another terminal, with the app running:
node tests/smoke.mjs
node scripts/check-database.mjs
node scripts/check-gemini.mjs
```

After updating Supabase, reconfigure the n8n Postgres credential and publish AF-01 before running the customer journey. The credentialed test runner creates clearly marked fictional records; review its prerequisites in [test documentation](TEST_RESULTS.md).
