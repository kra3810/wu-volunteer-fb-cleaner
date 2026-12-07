> **Hybrid update:** For the current free Cloudflare + Render gateway deployment, follow `cloudflare/DEPLOY.md` first. The new Render Blueprint requires a shared gateway secret; the direct Render frontend is not the intended public entry point.

# WU AI — public on-demand deployment using Render Free

This is a **pre-deployment configuration**, not a running cloud service. The user requires **zero paid services**. Neither a cloud instance nor a paid plan has been created. Secrets must be configured after reviewing the source code.

## Architecture

A **single Render Python Web Service** hosts both `index.html` (the website) and `/api/chat`, `/api/raw-analysis`, `/api/raw-synthesis` (the AI endpoints) on one HTTPS origin. The browser communicates with Supabase through its existing publishable key and RLS policies. Gemini credentials remain on Render, outside client assets.

The Render Blueprint specifies **Render Free ($0)**. The site and API remain reachable on demand while the home computer is off, but the process is not continuously running: it spins down after 15 minutes without traffic and wakes on the next request (often about one minute). Free use can be suspended under provider limits. Render Free offers a monthly workspace pool of 750 instance-hours. **Do not add a payment method or select billed extras.** Keep Gemini within its free quota.

When a visitor opens the site on this **same Render service**, the first
HTTP request for the homepage already wakes an idling instance. The browser
also automatically checks \`/api/health\` once after loading, without opening
the chat or using any Gemini quota. During cold start the site may take time
to display because HTML is hosted by that same sleeping instance. This does
**not** continuously ping the server or bypass Free plan limits. If the
website is hosted elsewhere (for example, GitHub Pages), this single-origin
setup must be changed before an external homepage can wake Render.

This plan is intended for a hobby prototype, not guaranteed 24/7 always-warm hosting. Strict always-on operation cannot be promised with a no-payment service.

## Before creating the service

1. **Review the local Git changes before pushing.** The current repository is public. Do not upload student exports, any .env files, private credentials, local session data or database dumps. Existing unrelated changes in `supabase/` must be reviewed rather than implicitly committed.
2. Review the GitHub repository settings and access. Prefer a **private deployment repository** while the site handles real student data.
3. Verify the Render creation screen says **Free ($0)**. Decline paid services, upgrades or add-ons.
4. Configure only the **Gemini secret** in Render: `GEMINI_API_KEY`. Never commit it to GitHub or JavaScript. Website credentials are **not** required and no login prompt is configured.
5. Connect the reviewed GitHub repository in Render and create a Blueprint from `render.yaml` **only if the service is Free ($0)**. It binds to Render's `PORT` and gets an `onrender.com` HTTPS hostname.
6. Open the HTTPS homepage. It is **publicly accessible without a password or login**.
7. Verify `/api/health` responds with `{"ok":true,"mode":"agent"}`, then test a room summary, a deterministic count, and consent-gated raw analysis using **non-sensitive test fixtures** before allowing real student data.
8. Check quota and cost usage for **Gemini and Render**. The app limits API POSTs to 12/minute per instance by default (`WU_AI_REQUESTS_PER_MIN`). This is **not** a complete monthly budget limit. Set provider-side quotas and billing alerts.

## Security notes

- This app intentionally **does not require login or a website password**. Anyone with its public URL can open the website. Public API endpoints can also be called directly by clients that omit `Origin`.
- The existing Supabase policies were **not changed**. The database currently grants broad `anon` access to `rooms` and `room_data`, including modification rights. These permissions are independent of the website. **Do not publish identifiable student data without authorization and addressing this risk.**
- Production browser POST requests reject cross-origin `Origin` headers, but this is **not authentication** and cannot prevent scripted callers from using API endpoints. The API limits requests per instance to protect Gemini quota; it cannot enforce a total monthly billing limit.
- The raw analysis workflow requests explicit consent before sending identified raw data to Gemini. This does not replace database-level access control.
- Keep `GEMINI_API_KEY` on the server. HTTPS is required; **do not expose a bare HTTP instance**.
- `/api/health` only reports the Python process status; it cannot guarantee Gemini or Supabase availability.

## Local verification

```bash
../novamart-agent/.venv/bin/python -m unittest ai_backend.test_cloud ai_backend.test_regression ai_backend.test_synthesis -q
node ai/test_raw.cjs
node ai/test_history.cjs
node ai/test_wake.cjs
```

For local development only:

```bash
../novamart-agent/.venv/bin/python -m uvicorn ai_backend.main:app --host 127.0.0.1 --port 8081 --env-file ../novamart-agent/.env --reload
```

`WU_AI_DEPLOYMENT=production` selects cloud operation without a website password. **Never** put `GEMINI_API_KEY` in `index.html`, `ai/*.js` or the committed Blueprint.
