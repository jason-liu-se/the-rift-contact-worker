# The Rift Contact Worker

A Cloudflare Worker, `the-rift-contact-worker`, that handles messages to The
Rift (riftsmp.ca). For each email sent to support@riftsmp.ca it:

1. Forwards the original to the shared support inbox.
2. Posts a notice, without any personal information, to a private Discord
   channel.
3. Sends one admin a read-only, plain text copy. Emails that are HTML-only or
   over the size limit (`src/config.ts`) aren't copied; the admin gets a note to
   open them in the support inbox instead.

It also answers the website's contact form at `POST /api/contact`. After
checking the origin, rate limit, fields, and Turnstile token, it emails the
question to the support inbox, then posts to Discord and sends the admin copy.
The fields are in `src/contact-form.ts` and the errors in
`src/contact-responses.ts`.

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
