# How Polichu works

A short tour for contributors. Polichu is one Next.js app: the dashboard, its API, and the Instagram webhook all run in the same process, backed by Postgres (or an embedded PGlite locally).

## A comment becomes a DM

```
Instagram ──webhook──▶ /api/webhook ──▶ verify signature (app secret)
                                      ──▶ answer 200 right away (Meta retries slow webhooks)
                                      ──▶ after(): engine.processWebhook()
                                              │
                                              ├─ match the comment against live automations (keywords, posts)
                                              ├─ public reply (optional)            ─┐
                                              ├─ DM: opening button / follow gate /   ├─▶ instagram.ts ──▶ Graph API
                                              │       email ask / the link          ─┘
                                              └─ write Activity log + counters (Postgres)
```

- **Button taps and DM replies** arrive as further webhooks. The `pending` table remembers where each person is in a flow (opening, follow gate, email).
- **Links** in DMs point to `/r/<automation>`, which counts the click and redirects.
- **Duplicates** are ignored using the event ids Meta sends.

## The dashboard

- `src/app/page.tsx` renders the app for a logged-in owner; everything else is client components in `src/components/`.
- Every dashboard call goes to `src/app/api/**/route.ts`, which starts with `guard(req)` (session cookie + same-origin check).
- Settings (tokens, app secret, AI key) are stored encrypted in the `settings` table.

## AI (optional)

All AI goes through `src/lib/ai/policy.ts`: one strict rule set, input sanitizing and personal-data redaction, untrusted-data wrapping, a daily request budget and an audit entry per action.

- **Sorting** (`comments.ts`): free rules first (emoji, automation keywords), then Claude labels the rest once; labels are stored.
- **What people keep asking** (`comments.ts`): groups recurring questions; the result is checked (no personal data, honest counts) and cached until new comments arrive.
- **Reply drafts** (`ai/drafts.ts`): a small agent with read-only tools (post caption, the creator's notes, keyword automations). It submits a draft through a tool; code checks every number, link and mention against what the tools returned. Nothing is posted until the creator clicks.

## Background work

- **Scheduler** (`scheduler.ts`): moves due posts through Instagram's container → publish flow with an atomic lease. Triggered every minute on self-hosted servers (`instrumentation.ts`), after webhooks and dashboard loads, and by `/api/cron/publish`.
- **Housekeeping** (`/api/cron`): token refresh (Instagram-login tokens), pruning old logs.

## Tests

`scripts/e2e.mjs` builds nothing itself: it starts the built app with `DRY_RUN=1`, a throwaway database and a fake Instagram, then drives it through signed webhooks and the dashboard API like a real user would.
