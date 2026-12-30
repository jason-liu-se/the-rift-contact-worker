---
name: pre-pr
description:
    Pre-PR checks for The Rift contact worker. Runs typecheck, lint, format
    check, and tests, then a code review of the branch. Use before committing a
    feature or opening a pull request.
---

Run every check below, even if an earlier one fails, then report.

## 1. Automated checks

Run these one at a time and capture each result. If `package.json` doesn't
define one, report it as not run.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
```

If the Wrangler config or dependencies changed, also run
`npx wrangler deploy --dry-run`, which bundles without deploying.

## 2. Code review

Use the `code-reviewer` agent to review the current branch against `main`,
including any uncommitted changes. If the changes touch spam checks, input
validation, CORS, email building, or secrets, also run `/security-review`.

## 3. Report

Give one short summary:

- **Checks:** pass or fail for each command. For failures, quote the relevant
  error lines.
- **Review:** the findings, most severe first.
- **Verdict:** ready for a PR, or the list of things to fix first.

Fix failing checks and Critical or Important findings that are in the branch's
scope, then re-run the affected checks. List the rest in the report (and the PR)
for the user to decide.
