# Contributing to Polichu

Thanks for helping! Bug fixes, features, docs and translations are all welcome, from first-timers too.

## Ways to help

- **Pick an issue:** look for [`good first issue`](https://github.com/shafi-vilayil2201-cyber/polichu/labels/good%20first%20issue) and [`help wanted`](https://github.com/shafi-vilayil2201-cyber/polichu/labels/help%20wanted). Comment on it so nobody else starts the same thing.
- **Something bigger?** Open an issue first and describe the idea. A quick agreement on the approach saves you a rewrite.
- **Found a security problem?** Don't open an issue. Follow [SECURITY.md](SECURITY.md).

## Run it locally (no Meta app needed)

```bash
npm install
npm run setup     # creates .env.local with a SECRET_KEY
npm run dev       # http://localhost:3000
```

- No database needed: without `DATABASE_URL`, Polichu uses an embedded Postgres in `./data`.
- `DRY_RUN=1` in `.env.local` fakes every Instagram call, so you can click around without a Meta app.
- `npm run build && npm run demo` starts a read-only demo full of sample data on http://localhost:3005.

## Making a change

1. Fork the repo and create a branch: `fix/short-description` or `feat/short-description`.
2. Keep the pull request focused: one fix or feature per PR. Small PRs get reviewed fastest.
3. Write commit messages in the imperative, saying what changes and why: "Retry failed DMs once after a rate limit".
4. Run the checks below, then open the PR and fill in the template.

```bash
npm run typecheck
npm run build
npm test          # end-to-end tests against a fake Instagram (TEST_DATABASE_URL to also test real Postgres)
```

CI runs the same checks plus a CodeQL security scan on every PR, and `main` only accepts PRs whose checks pass.

## Rules of the codebase

- **Every Instagram call has a `DRY_RUN` fake** in `src/lib/instagram.ts`, so tests and the demo never touch the network.
- **New behaviour gets an end-to-end check** in `scripts/e2e.mjs`. Bug fixes get a check that would have caught the bug.
- **Database changes** go in both the Drizzle tables and `BOOTSTRAP_SQL` in `src/lib/db/schema.ts`, and must be backwards compatible: add tables and columns (with defaults), never rename or drop. Existing installs upgrade by simply deploying.
- **Secrets** (tokens, keys) are only ever stored encrypted (`src/lib/crypto.ts`), never logged, never sent to the browser.
- **Dashboard API routes** start with `guard(req)` (login + CSRF check). Public routes (`/api/webhook`, `/r/…`, cron) verify a signature or secret instead.
- **No new runtime dependencies** without a short reason in the PR.

### AI features: stricter rules

AI code lives in `src/lib/ai/` and `src/lib/comments.ts`. It must:

1. Start every system prompt with `AI_POLICY` from `src/lib/ai/policy.ts`. Don't weaken those rules.
2. Pass anything written by the public or the creator through `sanitize()` and wrap it with `untrusted()`.
3. Validate every model output in code (see `checkDraft()` and `cleanTopics()`). The prompt alone is never a safeguard.
4. Call `spendBudget()` before each request and `auditAi()` after, and never log comment text.
5. Never act on its own. AI may sort, summarize and draft; posting and sending stay a human click.
6. Include a `DRY_RUN` path and an e2e check for every new rule.

## Where things live

See [docs/architecture.md](docs/architecture.md) for how a comment travels through the system.

| Path | What it does |
|---|---|
| `src/lib/engine.ts` | Automation rules: what to send, when (incl. lead capture, welcome, ice breakers) |
| `src/lib/instagram.ts` | Instagram API calls, and their `DRY_RUN` fakes |
| `src/lib/ai/policy.ts` | The rules and guardrails every AI feature follows |
| `src/lib/ai/drafts.ts` | AI reply drafts (tool-using agent, checked in code) |
| `src/lib/comments.ts` | Comment sorting (rules + optional Claude) and “What people keep asking” |
| `src/lib/scheduler.ts` | Publishing scheduled posts (`src/instrumentation.ts` runs it on self-hosted servers) |
| `src/lib/db/` | Database schema and connection |
| `src/lib/crypto.ts`, `src/lib/auth.ts` | Encryption, passwords, sessions, rate limits |
| `src/lib/demo.ts` | Sample data for the public demo (`PUBLIC_DEMO=1`) |
| `src/app/api/` | Webhook and dashboard API |
| `src/components/` | Dashboard UI |
| `scripts/e2e.mjs` | End-to-end tests |

## Review

The maintainer aims to reply to new PRs and issues within a few days. Expect questions or small change requests: they're normal, not a rejection. By contributing you agree your work is released under the [MIT license](LICENSE) and that you follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Docs

- [docs/architecture.md](docs/architecture.md): how the parts fit together
- [docs/troubleshooting.md](docs/troubleshooting.md): problems users hit and how to fix them
- [docs/app-review.md](docs/app-review.md): getting Advanced Access from Meta
- [ROADMAP.md](ROADMAP.md): what's planned
