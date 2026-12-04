## What does this change?

## How was it tested?
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] `npm test` (add a check in `scripts/e2e.mjs` for new behaviour)

## Checklist
- [ ] Database changes are in both the Drizzle tables and `BOOTSTRAP_SQL`, and backwards compatible
- [ ] New Instagram calls have a `DRY_RUN` fake in `src/lib/instagram.ts`
- [ ] README / docs updated if users will notice the change
- [ ] AI changes follow the AI rules in CONTRIBUTING.md (policy, sanitize, checks in code, budget, no auto-posting)
