# The Rift Contact Worker

A Cloudflare Worker, `the-rift-contact-worker`, that handles messages to The
Rift (riftsmp.ca): emails to support@riftsmp.ca and the website's contact form.

## Message flows

Every accepted message reaches the shared support inbox, and staff answer it
from there or on Discord:

| Flow                       | In the support inbox                        | How staff answer                                       |
| -------------------------- | ------------------------------------------- | ------------------------------------------------------ |
| Direct email               | The original, forwarded                     | Reply to the email                                     |
| Form, reply by **email**   | A new email, with the visitor as `Reply-To` | Reply to the email                                     |
| Form, reply by **Discord** | A new email, with the visitor's username    | Friend the visitor on Discord, then message them there |

### Direct email

1. Someone emails support@riftsmp.ca.
2. The Worker forwards the original to the support inbox. If that fails, the
   sender's server retries and the steps below don't run.
3. It posts a notice, without any personal information, to a private Discord
   channel.
4. It sends one admin a read-only, plain text copy. Emails that are HTML-only or
   over the size limit (`src/config.ts`) aren't copied; the admin gets a note to
   open them in the support inbox instead. Automatic replies and emails from our
   own addresses get no copy or note, to avoid loops.

### Contact form

1. The website sends the form to `POST /api/contact`. The fields are in
   `src/contact-form/contact-form.ts`.
2. The Worker checks the origin, rate limit, fields, and Turnstile token. If a
   check fails, nothing is sent and the visitor gets an error
   (`src/contact-form/contact-responses.ts`).
3. It emails the question to the support inbox. If that fails, the visitor gets
   an error and the step below doesn't run.
4. It tells the visitor the question was sent. In the background, it posts a
   notice to Discord (reference, topic, reply method, and time) and sends the
   admin a copy without the visitor's contact details.

In both flows, a failed Discord post or admin copy is only logged.

## Setup

Needs the Node.js version in `.nvmrc`.

```bash
npm ci
cp .dev.vars.example .dev.vars
npm run typecheck && npm run lint && npm test
```

## Secrets

Set each with `npx wrangler secret put <NAME>`. Locally they come from
`.dev.vars`.

| Name                   | Use                                                   | If it's missing                                                    |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `SUPPORT_INBOX`        | The shared Gmail                                      | Emails are refused, and senders retry. The form answers `INTERNAL` |
| `TURNSTILE_SECRET_KEY` | Checks that form visitors are people                  | The form answers `INTERNAL`                                        |
| `ADMIN_COPY_EMAIL`     | The admin who gets copies (optional)                  | No copies                                                          |
| `DISCORD_WEBHOOK_URL`  | The private channel's webhook. Treat it as a password | No Discord posts, and an error is logged                           |

## Local development

`npm run dev` only simulates emails, but it does post to the
`DISCORD_WEBHOOK_URL` in `.dev.vars`. To send it a test email:

```bash
curl 'http://localhost:8787/cdn-cgi/local/email?from=sam@example.com&to=support@riftsmp.ca' \
  --data-binary $'From: Sam <sam@example.com>\r\nTo: support@riftsmp.ca\r\nSubject: Test\r\nMessage-ID: <1@example.com>\r\n\r\nHello\r\n'
```

To test the form with Cloudflare's test key, which `.dev.vars.example` sets up:

```bash
curl http://localhost:8787/api/contact \
  -H 'Content-Type: application/json' -H 'Origin: http://localhost:4200' \
  -d '{"replyBy":"email","contact":"sam@example.com","topic":"Joining","message":"Hi","turnstileToken":"XXXX.DUMMY.TOKEN.XXXX"}'
```

## Going live

1. In Cloudflare Email Routing, verify the shared Gmail and the admin's email as
   destination addresses.
2. Check that riftsmp.ca can send: Cloudflare recommends onboarding it to Email
   Sending. The Worker sends copies from form@riftsmp.ca.
3. Create the private Discord channel and its webhook, and a Turnstile widget
   for riftsmp.ca.
4. Check that `namespace_id` in `wrangler.jsonc` isn't used by another rate
   limit in the Cloudflare account.
5. Deploy with `npm run deploy` (merging into `main` also deploys if
   Cloudflare's Git integration is on), then set the secrets.
6. Change the support@riftsmp.ca routing rule from "Send to an email" to "Send
   to a Worker", and pick `the-rift-contact-worker`.
7. Send an email from an outside address. It should arrive once, with one
   Discord post and one copy, and replying to the copy should reach only the
   support inbox.

**To undo it**, switch the routing rule back to the shared Gmail.

## Logs

Failures are logged as a step and a code, such as
`{"step":"discord","code":503}`, never with message contents or addresses.
Cloudflare's own invocation logs are off (`wrangler.jsonc`) because they include
senders' addresses and visitors' IP addresses.
