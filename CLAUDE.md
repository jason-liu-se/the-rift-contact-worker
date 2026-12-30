# CLAUDE.md

Cloudflare Worker (TypeScript) for The Rift Minecraft SMP (A.K.A. The Rift SMP).
It handles contact messages for the website ([`../website`](../website),
Angular). Setup, commands, and environment variables belong in `README.md`;
library versions in `package.json`.

## Commands

```bash
npm run dev                # local Worker (README "Local development")
npm run typecheck          # generate the Worker's types, then tsc
npm test                   # Vitest in the Workers runtime (needs no secrets)
npm run lint / format      # ESLint / Prettier (lint:fix, format:check)
```

Never run `npm run deploy`, change DNS, or change Email Routing rules: the user
does those.

## Purpose

1. **Direct emails** (`email()`, `src/direct-email/email-handler.ts`): forwards
   mail sent to support@riftsmp.ca to the shared inbox, then posts to Discord
   and sends the admin a read-only copy. The original always gets through, once:
   only a failed forward may throw, and nothing after it may.
2. **Contact form** (`fetch()`, `src/contact-form/contact-handler.ts`):
   `POST /api/contact` checks the origin, rate limit, fields, and Turnstile
   token, then emails the question to the shared inbox. Discord and the admin
   copy follow after the response, and neither can fail the request.

## Where code goes

| In `src/`        | What belongs there                                      |
| ---------------- | ------------------------------------------------------- |
| `direct-email/`  | Only the direct email flow                              |
| `contact-form/`  | Only the contact form flow                              |
| `notifications/` | What both flows send afterwards: Discord and admin copy |
| `shared/`        | Small helpers with no knowledge of either flow          |

## Rules

`.claude/rules/` holds standards for one area (naming, tests, secrets and
settings); each sets `paths` frontmatter so it loads only when matching files
are read or edited.

## Security

This Worker is a public endpoint that sends email and pings people, so treat
everything it receives as hostile.

- **Verify Turnstile on the server** for form submissions, through Cloudflare's
  siteverify endpoint, before any other side effect. A missing, invalid,
  expired, or reused token is a rejection, and so is a failed call to siteverify
  (fail closed).
- **Validate at the boundary.** For requests, check the method, content type,
  body size, and every field (type and length) before use.
- **Email headers.** Never put raw input in a header (CR/LF injection). The
  recipient comes from configuration, never from the request.
- **Email bodies.** Build them with `src/shared/email-body.ts`, which escapes
  everything for the HTML version. Never put raw input in HTML.
- **Discord.** Always send `allowed_mentions: { parse: [] }`, and never the
  message, its subject, or who sent it.
- **Origins.** The form accepts only the website's origins and sends no CORS
  headers, since the website is on the same origin. It isn't spam protection:
  scripts can fake it.
- **Secrets and personal data.** Webhook URLs are credentials. Never commit,
  log, or return them, and log only steps and codes (`src/shared/logging.ts`):
  library error messages can contain addresses.

## Git workflow

- Work on a branch, never `main`: `<type>/<issue>-<slug>`, `fix/…`,
  `refactor/…`.
- When a task is done and verified, commit in logical steps, push, and open a PR
  (`Closes #<n>`, summary, decisions, testing with what wasn't run, and risk).
  Open it as a draft when unsure. Don't wait to be asked; the PR is the review.
- Keep each PR reviewable: one concern, and ideally under about 500 lines of
  non-test code.
- Never merge into `main`, force-push, or push to `main` directly.

## Engineering standards

- **Version-specific best practices.** Follow the current Cloudflare Workers
  docs and patterns for the versions in `package.json` and the
  `compatibility_date` in the Wrangler config. Look up platform APIs and limits
  rather than relying on memory.
- **Design before building.** For a new pattern or a feature of several modules,
  first write a short design and get the user's OK.
- **Reuse and design.** Check for existing functions before writing new ones;
  extract duplication in the same change. Single responsibility, low coupling,
  pure functions, side effects (network, email, logging) at the edges.
- **Clarity.** Descriptive names (`.claude/rules/naming.md`), small functions,
  guard clauses, named constants. Simple over clever.
- **Comments.** Comment only what the code can't say (why, a non-obvious
  constraint), in as few words as it takes.
- **Write less code.** Humans review every line. Use what the Workers runtime
  provides, and skip speculative code (unused options, "just in case" branches,
  single-caller abstractions).
- **Errors.** Log details on the server; tell the caller only what they need to
  fix their request. Never report success for a message that wasn't delivered.
- **Dependencies.** Add a package only for substantial, likely-reused, or
  error-prone functionality, and justify it to the user.
- **Tests.** Few and sturdy: test behaviour a caller relies on
  (`.claude/rules/testing.md`).
- **Scope and debt.** Keep changes scoped. Fix minor debt and remove dead code
  in code you touch; raise major debt or unrelated refactors with the user.
- **Docs.** Update `README.md`, `.claude/rules/`, skills, and `CLAUDE.md` in the
  same change when what they describe changes. Point to code instead of copying
  values, and don't list Claude tooling here. Keep docs brief: prefer tables and
  short bullets, and cut any sentence a maintainer wouldn't miss.
