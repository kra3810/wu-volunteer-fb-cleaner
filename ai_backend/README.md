# WU AI Phase 2 (local prototype)
Run from repository root: `python -m uvicorn ai_backend.main:app --host 127.0.0.1 --port 8081`.
Open http://127.0.0.1:8081 or keep the existing localhost:8080 frontend.
Without GEMINI_API_KEY, the backend uses explicitly labeled local rules; no model calls.
For real Agent mode, set GEMINI_API_KEY in the terminal environment (never in a file in the web root); optionally set WU_AI_MODEL.
User-entered messages and recent chat history are sent to Gemini in Agent mode. Do not enter names, student IDs or confidential text. Only anonymous aggregate statistics are automatically sent; room IDs, filenames, original comments and individual records are excluded. Snapshot is client-provided and is not a trusted audit source.
Development only. Before public deployment require authenticated users, verified room authorization, server-side rate limits and privacy review. No database writes, no direct SQL, no database credentials. No public backend exposure.

Raw-source comparison: the browser prepares bounded batches (up to eight threads each), shows the complete selected payload for explicit consent, and only then sends it to the loopback Backend. Each batch has traceable evidence references; if some original comments or rows are truncated, the UI says so. If Gemini is temporarily unavailable, the Backend returns a **labeled local structural check**, not an AI semantic conclusion. Nothing is written to the database. Restart this Backend after source changes and reload the browser (cache-revisioned JavaScript files).


Accuracy regression checks (no real student data, no live model calls):
`../novamart-agent/.venv/bin/python -m unittest ai_backend.test_regression -v`.
Simple questions about distinct active students or rows within one named category are answered by local aggregate `query_table` calculations. Ambiguous questions are passed to the Agent rather than guessed. A filtered visible table and full file are separate scopes.


Raw-analysis readability and identity consent: The browser displays a compact overview (coverage, source linkage and cautions), then collapsible batches with evidence buttons. Before any raw request, the user must choose **anonymized** evidence (default recommended, best-effort masking of IDs, known names, authors, contact details) or explicitly **allow identifiable records for this request only**. The backend also masks identifying fields when `allow_identifiers=false`. Masking free-text is best-effort, so users should inspect the preview. Original records and the source database remain unchanged. Follow-up/resume uses the same privacy choice.


Agent model troubleshooting: Gemini `gemini-3.5-flash-lite` may return HTTP 503 specifically on the second completion after a function-tool call even when the first tool selection succeeds. The Agent now defaults to `gemini-3.5-flash`, which passed end-to-end tool-call tests. Override only the Agent with `WU_AI_AGENT_MODEL` if needed; `WU_AI_MODEL` remains a legacy common override, and raw-analysis uses its existing default. Agent requests retry one transient provider failure. An HTTP 200 `/api/health` confirms the local Backend is running, not that Gemini is guaranteed available. Restart Uvicorn after Python changes when it is not launched with `--reload`.


## Verification and synthesis (2026-11-25)

Run deterministic tests without student data or Gemini:

```bash
../novamart-agent/.venv/bin/python -m unittest ai_backend.test_regression ai_backend.test_synthesis -v
node ai/test_raw.cjs
```

When Gemini fails for an ordinary question, only well-defined calculations from the current snapshot are eligible for a labeled local fallback. Causal and semantic questions still fail clearly rather than receiving fabricated interpretations.

After explicit raw-data consent, batches are analyzed separately. If at least two batches have AI findings, the browser requests a secondary synthesis via `POST /api/raw-synthesis`. That endpoint only accepts bounded per-batch model answers, source reference labels, coverage counts and the authorized question — never the original comments or table rows. Citation namespaces `B1:E1`, `B2:E1` keep references unique. A secondary single-turn Gemini model uses `WU_AI_SYNTHESIS_MODEL` (default `gemini-3.5-flash-lite`) with a bounded alternate model for transient failures. If the synthesis or citations cannot be verified, the UI preserves the complete batch reports without inventing a combined conclusion.

The identity-sharing choice applies to this analysis workflow only. For anonymized requests, the client masks recognized names and IDs, the backend masks again, and pseudonyms are kept stable across batches. This remains best-effort for free-text identifiers: inspect the preview before approving.

No Supabase data, row values or source CSVs are modified. Because the UI's original evidence indexing is keyword/size-limited, a complete real-data audit and browser interactive verification remain separate from these synthetic tests. Restart Uvicorn unless using `--reload`.


## Temporary chat history in the same browser tab

WU AI stores a small, local-only history using `sessionStorage` (script: `ai/history.js`).
This restores **completed, non-sensitive user/assistant exchanges** after page navigation
and reload, independently for each room/file/mode and for the home screen.
The limit is 14 recent exchanges per context, 10 contexts, and 12 hours;
the history also disappears when the browser tab session ends. Nothing is sent
to Supabase or stored on the backend.

Consent previews, raw evidence, analysis reports, incomplete requests, failed
responses, private searches, and texts containing detected personal information
are intentionally excluded. The text filter is conservative; free text should
not be considered a security-grade de-identification tool. The `+ แชตใหม่`
button clears the current context's saved history as well as the visible chat.

Testing:
`node ai/test_history.cjs` (reload, navigation, privacy, expiry, storage corruption).

## Quota-triggered Gemini model failover (2026-11-26)

The AI Agent keeps its original primary model **gemini-3.5-flash**.
If Gemini returns **HTTP 429** (rate/token/daily quota), the router tries
**gemini-3.5-flash-lite**, then **gemini-3.1-flash-lite**. These models
were individually tested via live Tool Calling on 2026-11-26.
The user receives a genuine Gemini Agent response, not a rule-based replacement.

Raw evidence analysis and cross-batch synthesis also use the backup list on
quota HTTP 429; their primary remains gemini-3.5-flash-lite.
Other API errors do not trigger this quota-based model rotation. The older
synthesis 5xx fallback remains separate. Exhausted models are cached
as unavailable in this process for 30–900 seconds, potentially longer for
daily quota. A process restart clears this local cache, not Google's quotas.

Optional WU_AI_FALLBACK_MODELS is a comma-separated list of up to two
backup models; the default is gemini-3.5-flash-lite,gemini-3.1-flash-lite.
Do not configure paid models with a Free Tier project.
The response includes model_used and fallback_model=true when switched,
allowing the browser to indicate which Gemini model responded.
All models blocked means the API reports a quota failure instead of
presenting local rules as an AI answer. Supabase is unchanged.

Offline test: python -m unittest ai_backend.test_model_failover -v
