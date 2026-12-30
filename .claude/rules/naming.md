---
paths:
    - "src/**/*.ts"
    - "test/**/*.ts"
    - "scripts/**/*"
    - "*.config.*"
---

# Naming

This is a production codebase that people read and review: a name should tell a
reader what something is or does without opening its definition. Short is good
when it's still clear in context (`results` in a function with one kind of
result, `i` in a short loop); generic is not (`data`, `item`, `value`, `info`,
`handle`, `process`, `temp` once a scope holds more than one candidate).

## Descriptive names

- Name for what it is or does in this domain, not its type or the code's
  mechanics: `contactMessage`, not `data`; `allowedOrigins`, not `list`.
- Disambiguate when a scope holds several similar things: `discordResponse` and
  `turnstileResponse`, not `response` and `response2`.
- A function name says what it does to what. If a reader would ask "what in
  order?" or "converts what?", it's too vague: `processInOrder` or
  `saveItemsInOrder`, not `inOrder`. If the honest name needs "and", the
  function likely does too much (split it).
- Abbreviations common in web development are fine (`url`, `id`, `btn`, `res`,
  `req`, `err`, `ms`); spell out ones a reader would have to decode
  (`contactMessage`, not `cm`).

## Casing and form

- `camelCase` for variables, functions, properties, and methods.
- `PascalCase` for classes, interfaces, types, and enums. No `I` prefix on
  interfaces (`ContactMessage`, not `IContactMessage`).
- `SCREAMING_SNAKE_CASE` for fixed, module-level constant values (`MAX_RETRIES`,
  `REQUEST_TIMEOUT_MS`). Include the unit in the name when there is one.
- Booleans (variables, properties, parameters) read as a yes/no question with an
  `is`, `has`, `should`, `can`, or `was` prefix: `isVerified`, not `verified`.
- Functions and methods are verb phrases (`sendEmail`, `formatDate`). Use the
  verb that says how the value comes back: `get` for returning something already
  at hand or cheaply derived, `fetch`/`load` for requests, `find` when it may
  return nothing, `create`/`build`/`to` for new values (`toDiscordMessage`). A
  function returning a boolean reads as a question (`isAllowedOrigin`).

## Files

- `kebab-case`, named for the main thing the file exports, with no type suffix.
  Tests share the base name of the file they test.
- One concept per file. Types used by only one module live with that module.
