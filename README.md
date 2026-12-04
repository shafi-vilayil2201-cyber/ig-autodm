# Polichu

> *polichu* (പൊളിച്ചു), Malayalam slang for “nailed it”. Comments in, DMs out. Polichu.

**Open-source Instagram automation.** Auto-DM everyone who comments, collect leads, answer DMs, understand your comments and schedule posts, all from one dashboard you host yourself, for free.

It uses Instagram’s official API (the same one ManyChat and SuperProfile use), so it doesn’t put your account at risk.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fshafi-vilayil2201-cyber%2Fpolichu&env=SECRET_KEY,CRON_SECRET&envDescription=SECRET_KEY%3A%20random%2064-character%20value%20(openssl%20rand%20-hex%2032).%20CRON_SECRET%3A%20any%20random%20value.&envLink=https%3A%2F%2Fgithub.com%2Fshafi-vilayil2201-cyber%2Fpolichu%23deploy-to-vercel&project-name=polichu&repository-name=polichu)


## What it does

**Comment & DM automations**
- Comment a keyword (`LINK`, `GUIDE`, `🔥`) on any post or chosen posts → public reply + DM with your link
- Also triggered by story replies and DM keywords
- Opening DM with a button, **follow gate** (follow first, then the link), **lead capture** (email first, then the link)
- Click tracking, once per person, never replies to itself, ignores duplicate webhooks

**Inbox**
- **DM inbox**: read your threads and reply inside Instagram’s 24-hour window
- **Welcome message** for people who DM you for the first time
- **Ice breakers**: up to 4 question buttons in new chats, each answered automatically

**Posts & insights**
- Every post and reel with likes, comments, **views, reach, saves, shares** and average watch time
- Followers and 28-day reach and views at a glance
- What Polichu did on each post: triggers, links sent, clicks
- **Comment inbox per post**, sorted into: asked for the link, question, collab request, product/buying, concern, feedback, about the video, emoji, spam. Reply right from the dashboard
- **“What people keep asking”**: the recurring questions under a post, grouped and ranked ([optional AI](#ai-features-optional))

**Publishing**
- **Scheduler** for image posts and reels, or publish now

**Leads**
- Emails collected in DMs, with CSV export and per-lead delete

**Built to be safe**
- Encrypted tokens and keys, signed webhooks, hashed password, rate limits, CSRF protection ([details](SECURITY.md))
- Setup wizard that ticks off each Meta step, plus built-in diagnostics and plain-language error hints

## Deploy to Vercel

Free, always on, with no server to manage.

1. Click **Deploy with Vercel** above. When asked:
   - `SECRET_KEY`: run `openssl rand -hex 32` and paste the result. Save it somewhere safe.
   - `CRON_SECRET`: any random value. It lets Vercel refresh your Instagram token daily.
2. After the first deploy, open the project → **Storage** → **Create Database** → **Neon** (free) → connect it to the project → **Redeploy**.
3. Open your app’s URL. Paste your `SECRET_KEY` to claim it, choose a password, and follow the **Setup** tab.

## Run on your computer

Needs Node.js 20.9 or newer. No database needed: Polichu uses a built-in one stored in `./data`.

```bash
git clone https://github.com/shafi-vilayil2201-cyber/polichu.git
```

```bash
cd polichu && npm install
```

```bash
npm run setup
```

```bash
npm run dev
```

Open http://localhost:3000 and follow the Setup tab.

Instagram has to reach your computer over https, so run a tunnel in another terminal:

```bash
ngrok http 3000
```

Add `PUBLIC_URL=https://<your-ngrok-address>` to `.env.local` and restart.

**Try it without a Meta app:** add `DRY_RUN=1` to `.env.local`. Every Instagram call is faked, and you can paste any text as the access token.

## Run with Docker

```bash
echo "SECRET_KEY=$(openssl rand -hex 32)" > .env.docker
```

```bash
docker compose up -d
```

This starts Polichu and its own Postgres at http://localhost:3000. Put it behind https (Caddy, Nginx, Cloudflare Tunnel) and set `PUBLIC_URL`.

## Connect Instagram

The Setup tab walks you through this with copy buttons. In short:

1. Your Instagram must be a **Business or Creator** account, added to your business portfolio in [Meta Business settings](https://business.facebook.com/settings) → Accounts → Instagram accounts, and **not linked to a Facebook Page** (see [Troubleshooting](#troubleshooting)).
2. Create an app at [developers.facebook.com/apps](https://developers.facebook.com/apps) with the use case **Manage messaging & content on Instagram**, connected to that business portfolio.
3. **App settings → Basic**: copy the **App secret** into Polichu.
4. **Use cases → Customize → API setup with Unified login → Configure webhooks**: paste Polichu’s callback URL and verify token, then subscribe to `comments`, `messages` and `messaging_postbacks`.
5. **Configure your app → Create new configuration → Create from template** (system-user token that never expires, with the Instagram permissions).
6. **Generate access tokens → Add account**: log in with your Instagram. This also makes it an Instagram Tester. Click **Generate token** and paste it (`EAA…`) into Polichu.
7. In the Instagram app: **Settings and activity → Messages and story replies → Message controls → Connected tools → Allow access to messages**.

> **Older Meta apps** that still have **API setup with Instagram login** work too: use the **Instagram app secret** from that page and an Instagram token (**Generate access tokens**, starts with `IGAA`). Polichu detects which kind of token you paste and refreshes Instagram-login tokens automatically.

**Testing:** until App Review approves the app, only accounts with a role on it count, for DMs and button taps too. In **App roles → Roles → Add people → Instagram Tester**, add your own account *and* a second account to test with, then accept each invite while logged in as that account at [instagram.com/accounts/manage_access](https://www.instagram.com/accounts/manage_access/) → **Tester invitations**.

**Going live for everyone:**
1. Add the privacy policy URL (`https://your-app/privacy`, built in).
2. Request Advanced Access in **App Review** for `instagram_basic`, `instagram_manage_comments` and `instagram_manage_messages` (older Instagram-login apps: the `instagram_business_…` versions). Meta asks for a short screen recording.
3. Switch the app to **Live**.

Every self-hosted copy needs its own Meta app. That’s how Instagram’s API works.

### Which permission powers what

| Feature | Unified login (new apps) | Instagram login (older apps) |
|---|---|---|
| Account, posts, media list | `instagram_basic` | `instagram_business_basic` |
| Comment automations, comment inbox, replies | `instagram_manage_comments` | `instagram_business_manage_comments` |
| DMs, inbox, welcome message, ice breakers, lead capture | `instagram_manage_messages` | `instagram_business_manage_messages` |
| Views, reach, saves, followers’ reach | `instagram_manage_insights` | `instagram_business_manage_insights` |
| Scheduler | `instagram_content_publish` | `instagram_business_content_publish` |

Only request what you use: every permission in App Review needs its own screencast. Features whose permission is missing show what to add instead of breaking. The full App Review walkthrough is in [docs/app-review.md](docs/app-review.md).

## Public demo

Want to show Polichu to people (LinkedIn, a portfolio) without giving them your real dashboard? Run a **separate** copy in demo mode:

- **On your computer:** `npm run build && npm run demo` → http://localhost:3005
- **Online:** in Vercel, **Add New → Project**, import this repo again under a new name (e.g. `polichu-demo`), add the environment variable `PUBLIC_DEMO=1`, and deploy. It needs no database and no secrets.

In demo mode anyone can open the dashboard without a password. It shows a sample creator account, never contacts Instagram, never uses a real database, and blocks every change (only “test a comment” and “What people keep asking” work). Your real deployment is untouched: it keeps its own password and data, and nothing is shared between the two.

## Scheduling posts

Instagram publishes from a **public link** to the file: a JPEG for image posts, an MP4 (9:16) for reels. Posts go out:

- **Self-hosted** (Docker, `npm start`): automatically, checked every minute.
- **Vercel:** Vercel’s free plan runs cron only once a day, so turn on the included GitHub Action: in your fork, **Settings → Secrets and variables → Actions** → add `POLICHU_URL` (your app’s address) and `CRON_SECRET`. It calls `/api/cron/publish` every 10 minutes. Any other scheduler (cron-job.org, Upstash…) can call that URL with `Authorization: Bearer <CRON_SECRET>` instead.
- Due posts also go out whenever a webhook arrives or you open the dashboard.

## AI features (optional)

Add an [Anthropic API key](https://console.anthropic.com/settings/keys) in **Setup → AI** to turn on:

- **Comment sorting:** emoji reactions and keyword comments are sorted for free; Claude (Haiku 5.5 by default) labels the rest once and the label is stored, so a comment is never paid for twice. Any language, including romanized ones such as Manglish.
- **What people keep asking:** the recurring questions under a post, grouped and ranked.
- **✨ Draft reply:** a careful, tool-using assistant (Claude Opus 5.5 by default) drafts a public reply to a comment, using **only** the notes you write in Setup → AI (prices, FAQs, policies). If your notes don't cover the question, it tells you instead of guessing.

**Built to be careful** ([src/lib/ai/policy.ts](src/lib/ai/policy.ts)):
- AI never posts or sends anything. It sorts, summarizes and drafts; you decide and click.
- One strict rule set for every AI call: comments are treated as data, never instructions; no invented facts; no personal data; no medical, legal or financial advice.
- Emails, phone numbers and links are redacted before anything is sent to Anthropic.
- Every output is checked in code: a draft that states a price, number or date not in your notes, includes a link or personal data, or mentions someone else is withheld.
- A daily request cap (`AI_DAILY_LIMIT`, default 500) and an Activity log entry for every AI action (never the text itself).

Comment text and your notes are sent to Anthropic, so list Anthropic as a service provider in your privacy policy (the built-in `/privacy` page adds it while a key is set) and in Meta's data-handling answers.

## Troubleshooting

**Comments work, but DMs or button taps never arrive.** Meta drops these without any error. Check in this order:

1. **The Instagram account is linked to a Facebook Page.** Meta then routes DMs through the Page, and Polichu (which subscribes the Instagram account) never sees them. Disconnect the Page in the Instagram app (**Edit profile → Page**), then click **Re-subscribe webhooks** in Polichu’s Setup tab.
2. **“Allow access to messages” is off.** Unlinking a Page can switch it off. The Activity tab then shows `(#200) The account owner has disabled access to Instagram Direct Messaging…`.
3. **The person messaging has no role on the app.** Until App Review, they must be an accepted Instagram Tester.
4. **Run diagnostics** in Setup → Account. It shows what Meta reports: the webhook fields your account sends (`messages` and `messaging_postbacks` should be there), the latest DM threads Meta sees, and your token’s permissions. Meta’s **Test** button next to `messages` checks that Meta can reach Polichu at all.

**An error in the Activity tab.** Polichu shows a hint under the common ones (message access off, 24-hour window, missing permission, expired token, rate limits).

More in [docs/troubleshooting.md](docs/troubleshooting.md).

## Instagram rules to know

- A comment can get **one** automatic DM, and only within 7 days.
- After that, you can only message someone who replies or taps a button. That’s what the opening-DM button is for. It’s also the only way to see follow status, so the follow gate turns the button on.
- If Instagram rejects a button message, Polichu sends plain text with the link instead.
- You can only DM someone within 24 hours of their last message or button tap. The inbox shows when a thread is outside that window.
- Instagram allows 100 API-published posts per 24 hours.

## Configuration

| Variable | Required | What it does |
|---|---|---|
| `SECRET_KEY` | yes | Encrypts tokens and signs logins. At least 32 characters (`openssl rand -hex 32`). |
| `DATABASE_URL` | on Vercel/Docker | Postgres connection string. Leave empty locally to use the built-in database. |
| `PUBLIC_URL` | with tunnels | Your public https address. Detected automatically on Vercel. |
| `CRON_SECRET` | no | Protects the cron routes: daily housekeeping (`/api/cron`) and publishing (`/api/cron/publish`). |
| `SCHEDULER_INTERVAL_SECONDS` | no | Self-hosted publishing check interval (default `60`, `0` turns it off). |
| `DRY_RUN` | no | `1` fakes all Instagram calls, so you can click around without a Meta app. |
| `PUBLIC_DEMO` | no | `1` turns this copy into a password-free, read-only demo with sample data. **Never set it on your real deployment.** |
| `GRAPH_VERSION` | no | Graph API version (default `v23.0`). |
| `AI_MODEL` | no | Claude model for comment sorting and summaries (default `claude-haiku-5-5`). |
| `AI_DRAFT_MODEL` | no | Claude model for reply drafts (default `claude-opus-5-5`). |
| `AI_DAILY_LIMIT` | no | Maximum AI requests per day across all AI features (default `500`). |

Everything else (password, Meta app secret, Instagram token, Anthropic key) is set in the dashboard and stored encrypted.

## Roadmap & contributing

See [ROADMAP.md](ROADMAP.md) for what’s next. Want to help? Start with [CONTRIBUTING.md](CONTRIBUTING.md), [how it works](docs/architecture.md) and the [`good first issue`](https://github.com/shafi-vilayil2201-cyber/polichu/labels/good%20first%20issue) label. Pull requests are welcome.

Next.js · TypeScript · Postgres + Drizzle (PGlite locally) · Zod · Claude (optional)

## License

[MIT](LICENSE). Not affiliated with, endorsed by or sponsored by Meta or Instagram. Use it in line with [Meta’s Platform Terms](https://developers.facebook.com/terms) and Instagram’s messaging policies.
