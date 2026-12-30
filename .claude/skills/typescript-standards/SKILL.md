---
name: typescript-standards
description:
    TypeScript conventions for The Rift contact worker covering typing,
    immutability, and error handling. Use as reference when writing or reviewing
    TypeScript code.
user-invocable: false
---

# TypeScript Coding Standards

Type safety, immutability, and error handling for this Cloudflare Worker.
`CLAUDE.md` and the lint/format configs take precedence over anything here.

Formatting is owned by Prettier (`.prettierrc`, `.editorconfig`); run it rather
than formatting by hand, and don't restate its values elsewhere.

## Naming

Names and file names follow `.claude/rules/naming.md`.

## Imports and exports

- Named exports only, except the Worker's entry module, whose handlers must be
  the default export.
- No circular imports. If two files need each other, extract the shared part.

## Type safety

Keep the compiler in strict mode.

- Never use `any`. Use `unknown` and narrow it, or define a proper type.
- No `// @ts-ignore`. If a suppression is unavoidable, use `// @ts-expect-error`
  with a comment explaining why.
- Let TypeScript infer obvious types; annotate function parameters, public
  return types, and anything inference gets wrong.
- `interface` for object shapes, `type` for unions, intersections, and mapped
  types.
- Discriminated unions over optional fields for mutually exclusive states.
- `as const` for literal values, `satisfies` to check a value against a type
  without widening it.
- Treat request bodies, inbound email, and responses from other services as
  untrusted at the boundary: start from `unknown`, then validate and narrow.

```typescript
// Discriminated union instead of { data?: T; error?: string }
type ValidationResult<T> =
	{ status: "valid"; data: T } | { status: "invalid"; message: string };
```

## Immutability

- `const` by default, `let` only when reassignment is required, never `var`.
- Update objects and arrays by copying: `{ ...obj, key: value }`,
  `[...arr, item]`.
- Don't mutate function parameters or shared state. Use `readonly` parameters,
  `Readonly<T>`, and `readonly T[]` to make that explicit.

## Error handling

- Handle errors from every Promise that can fail, and check `response.ok`:
  `fetch` doesn't reject on an error status.
- Await every Promise or pass it to `ctx.waitUntil`; the runtime can cancel work
  left floating once the handler returns.
- Never swallow errors silently. If an error is genuinely ignorable, comment
  why.
- Handle errors where you can do something about them (usually the handler), not
  around every call.
- Run independent requests in parallel (`Promise.all`, or `Promise.allSettled`
  when one failing shouldn't hide the other), not one after another.

## Anti-patterns

- `any`, `var`, `// @ts-ignore`.
- Deep nesting; use guard clauses and early returns.
- Magic numbers and strings; use named constants.
- Long functions doing several things; split them so each has one job.
- Copy-pasted logic; extract it into a shared function.
