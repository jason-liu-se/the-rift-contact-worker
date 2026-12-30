---
paths:
    - ".dev.vars*"
    - ".env*"
    - "wrangler.*"
    - "src/**/*.ts"
---

# Secrets and settings

- **Secrets** (webhook URL, Turnstile secret key) are Worker secrets in
  production (`wrangler secret put <NAME>`) and live in the gitignored
  `.dev.vars` locally. Never put them in the Wrangler config, code, or tests.
- **Settings that aren't secret** (such as allowed origins) go in `vars` in the
  Wrangler config. The repo is on GitHub, so ask the user before committing an
  email address.
- Read both from the handler's `env` argument, typed by `wrangler types`. Rerun
  it after changing the config.
- Use Cloudflare's published Turnstile test keys for development and tests,
  never in production.

To add one: add it to the config or `.dev.vars.example` (placeholder value
only), regenerate the types, and add it to the README's table. Then ask the user
to set the real value; don't read or edit `.dev.vars` yourself.
