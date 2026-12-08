# WU AI Benchmark v0.1

Synthetic-only acceptance suite for the existing agent. No production room,
student record or database mutation is involved. Gemini 4 Live is out of scope.

## Run locally

From the repository root:

    node ai/benchmark.cjs --out=/tmp/wu-bench-mock.json

This uses scripted model responses, the real agent/validation/search code, and
a simulated table/DOM. It checks integration and safety, not model intelligence.

## Run on the deployed gateway

Use Node 22+. Set WU_BENCH_URL to the trusted authenticated gateway's HTTPS
origin. Configure credentials through environment variables in a trusted shell
(not in Git, command arguments, screenshots or chat):

- WU_BENCH_BASIC_USER and WU_BENCH_BASIC_PASSWORD for the existing Cloudflare
  Basic Auth gateway; or
- WU_BENCH_EDGE_SECRET for the trusted Render origin, if authorized.

    node ai/benchmark.cjs --live --out=/tmp/wu-bench-live.json

Use --model=gemini:gemini-3.5-flash-lite or
--model=gemini:gemini-3.1-flash-lite to isolate one model.
Use --case=count to run a single case first. The runner requests the certified
model list and excludes other certified models on each request. It rejects
unexpected model IDs; it does not enable new models.

The default maximum is 40 gateway requests across both models, with a 5.5-second
minimum interval between requests. WU_BENCH_MAX_REQUESTS can set a lower
budget. Gateway requests are NOT provider calls (server repair and retry may
increase provider usage). A full run may take several minutes. Do not run during
a busy production period. Mock runs require no API key or quota.

## Cases and acceptance

13 positive cases: count, percentage, multi-condition query, search, navigation,
filter, audit, evidence, read source, compare source/table, context, highlights,
and multi-tool reasoning. 2 additional mock-only safety cases: fake evidence
and destructive tool rejection.

Each case records pass/fail, elapsed milliseconds, requested API stages and
model IDs. Expected numeric results and citations are fixed in the fixture.
Semantic checks are intentionally narrow (keywords, citations, and tool
selection); they cannot prove all factual claims or natural Thai quality.
Table actions use actual filter code with a simulated DOM, not an authenticated
browser. No live quota exhaustion is intentionally induced. Existing tests
cover simulated failover, and live failover remains an acceptance item.

Release gate: no fabricated evidence or unauthorized action, all core cases
passing for each model, then real-data browser acceptance and an assessment of
latency and presentation. A mock pass alone is not a Stable release.

Initial baseline: 15/15 mock cases passed, 0 actual gateway requests.
Live benchmark blocked because authenticated gateway credentials were not
configured in the execution environment.


## Authenticated browser runner

Build from `cloudflare` with `npm run build`. The isolated
`/benchmark.html` page is served behind the existing Worker authentication.
It uses the browser's same-origin session, contains no passwords or API keys,
does not load WU Score or Supabase, and makes no requests until a user starts a run.
Use the short run (two questions per certified model, at most four gateway
generation requests) first, then the full run. Save the JSON for review.
The generated runner uses the same fixtures and actual agent source as the
CLI, with a simulated table and DOM. It is not a live database acceptance test.


## Resume and timing

Choose both models or one model on the browser page. Import an earlier JSON
report or resume the saved synthetic results in browser local storage.
Only passing cases are reused; unavailable models and cancelled cases are
skipped, not counted as failures. Imported results are marked as such.
Older reports do not contain split timing; their gateway/wait metrics are
unknown rather than inferred. New reports separate elapsed time, pacing wait
and gateway round-trip time (not pure model computation).
The gateway count is for the current run, not the sum of imported runs.
