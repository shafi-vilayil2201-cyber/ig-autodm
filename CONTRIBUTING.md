# Contributing

Thanks for helping! Issues and pull requests are welcome.

## Run it locally

```bash
npm install
npm run setup     # creates .env.local with a SECRET_KEY
npm run dev       # http://localhost:3000
```

No database needed: without `DATABASE_URL`, AutoDM uses an embedded Postgres stored in `./data`.
Set `DRY_RUN=1` in `.env.local` to fake every Instagram call and click around without a Meta app.

## Before opening a pull request

```bash
npm run typecheck
npm run build
npm test          # end-to-end tests with a fake Instagram
```

To also test against a real Postgres, set `TEST_DATABASE_URL`.

## Where things live

| Path | What it does |
|---|---|
| `src/lib/engine.ts` | Automation rules: what to send, when |
| `src/lib/instagram.ts` | Instagram API calls |
| `src/lib/db/` | Database schema and connection |
| `src/lib/crypto.ts`, `src/lib/auth.ts` | Encryption, passwords, sessions |
| `src/app/api/` | Webhook and dashboard API |
| `src/components/` | Dashboard UI |

Changing the database? Update both the Drizzle tables and `BOOTSTRAP_SQL` in `src/lib/db/schema.ts`, and keep changes backwards compatible (add columns with defaults, don’t rename).
