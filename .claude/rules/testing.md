---
paths:
    - "**/*.{test,spec}.ts"
    - "test/**/*"
    - "vitest.config.*"
---

# Testing

Tests prevent undesired behaviour; they shouldn't limit development. A test is
worth having if it catches a regression a user or caller would notice.

- **Behaviour, not implementation.** Assert status codes, response bodies, and
  what is sent to Discord and email, not which internal function ran.
- **One test per behaviour.** Put the branches of one piece of logic (each
  invalid field, each Turnstile failure) in one table-driven test.
- **Cover the rejections.** For each spam or validation check, assert the
  request is refused _and_ that no email or ping went out.
- **Cover upstream failures**: Turnstile, Discord, or email sending being down
  or returning an error.
- **Never call real services.** Mock outgoing requests and email, so tests need
  no secrets and can't ping the channel.
- **Before adding a test**, ask whether a regression there would otherwise ship
  unnoticed. If not, skip it.
