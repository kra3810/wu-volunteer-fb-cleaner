# Model Gateway (WU AI)

Phase 1: server-side provider failover; the existing Agent Tools and raw-data review workflow are preserved.

## Activate optional providers

Gemini is the primary and keeps the existing configuration. On the **server only**, optionally add:

| Environment variable | Value / purpose |
| --- | --- |
| WU_AI_FREE_PROVIDER_OPT_IN | 1 only after verifying every configured account is on a free/no-paid-usage plan |
| GROQ_API_KEY | Groq key |
| WU_AI_GROQ_MODEL | Tool-capable model ID, e.g. openai/gpt-oss-20b (verify availability) |
| OPENROUTER_API_KEY | OpenRouter key |
| WU_AI_OPENROUTER_MODEL | openrouter/free or an explicit :free model ID |
| CLOUDFLARE_AI_TOKEN | Account-scoped Workers AI API token |
| CLOUDFLARE_ACCOUNT_ID | Account ID |
| WU_AI_CLOUDFLARE_MODEL | Tool-capable Workers AI model ID, e.g. @cf/openai/gpt-oss-20b (verify availability) |
| WU_AI_PROVIDER_ORDER | Optional comma-separated order of backup providers: groq,openrouter,cloudflare |

Only configure providers you have checked. Models and quotas may change. OpenRouter is restricted to the free router or :free IDs. The gateway cannot verify the billing tier of external accounts: enforce free/no-billing limits on the provider side. Do not add paid credits or enable auto-recharge for this project. Do not put secrets in GitHub Pages, frontend JS, or the repository.

The frontend displays a per-page-session checkbox for backup providers. When enabled, ordinary chat requests may be sent to those providers (including the user's text and history). Original student evidence/raw review and synthesis remain on Gemini, with the existing approval workflow. The gateway is not a privacy guarantee for personally identifying text typed into ordinary chat.

## Test and operate

Run `python -m unittest ai_backend.test_gateway ai_backend.test_model_failover ai_backend.test_cloud ai_backend.test_regression ai_backend.test_synthesis` in the project's Python environment. The gateway tests use simulated API errors, not real provider calls. Before public deployment, verify each real provider completes a tool-call cycle with synthetic data. Health reports configured providers, not live quota or model availability.

Model selection and cooldown are in-process; restarting the service clears cooldown state. The Render free blueprint is still subject to sleeping/cold start. A separate always-available Cloudflare Worker entry point, browser WebLLM fallback, production authentication and deployment validation are not implemented by this gateway phase. Never expose an unauthenticated AI API with your provider keys.

