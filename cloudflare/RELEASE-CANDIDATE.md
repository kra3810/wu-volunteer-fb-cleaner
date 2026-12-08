# WU AI release candidate — 2026-12-08

This snapshot records the currently deployed frontend/worker and the Render
backend commit bfe66716de115c4edb1899426219f20f5ddd3243.
Cloudflare production version at snapshot: 553c8f4a-d61d-44b8-9130-b1780adb888c.

## Build and verification

From repository root:
- `node --test ai/test*.cjs`
- `python -m unittest discover -s ai_backend -t .` (after installing backend requirements)
- `cd cloudflare && npm ci && npm test && npm run build`

The build verifies the three pinned vendor assets and downloads missing assets
only if their SHA-256 matches the known deployed bytes. No runtime download is
required for the browser. Use Node 22+ for deployment.

## Acceptance status

- 28 frontend/agent tests, 83 backend tests, 18 Worker tests passed.
- Render logs show both Gemini Flash Lite models passed certification.
- User confirmed the score lookup and table-navigation fixes work.
- Full-file source analysis, per-model tool coverage, real quota failover and
  evidence identity accuracy still require end-to-end acceptance. No claim that
  a real-data run completed just because the mocked suite passed.
- No new model, paid plan, database changes or credentials in this snapshot.
- Gemini 4 Live is not enabled: audio-oriented WebSocket output needs a separate
  adapter and equivalent evidence/tool validation.
