# AutoDM

**Open-source Instagram auto-DM.** When someone comments on your post or reel, they automatically get a DM with your link, like ManyChat or SuperProfile, but self-hosted and free.

It uses Instagram’s official API (the same one those tools use), so it doesn’t put your account at risk.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fshafi-vilayil2201-cyber%2Fig-autodm&env=SECRET_KEY,CRON_SECRET&envDescription=SECRET_KEY%3A%20random%2064-character%20value%20(openssl%20rand%20-hex%2032).%20CRON_SECRET%3A%20any%20random%20value.&envLink=https%3A%2F%2Fgithub.com%2Fshafi-vilayil2201-cyber%2Fig-autodm%23deploy-to-vercel&project-name=ig-autodm&repository-name=ig-autodm)

## Features

- **Triggers:** comments on any post or specific posts/reels, story replies, or DMs
- **Keywords** (`link, guide, 🔥`) or any comment; whole-word, not case-sensitive
- **Public reply** under the comment (“Sent you a DM 📩”), picked at random from your variations
- **Opening DM with a button** (“Send me the link”)
- **Follow gate:** people who don’t follow you are asked to follow first, then get the link
- **Link DM** with a button, plus **click tracking**
- **Stats and activity log:** triggers, links sent, clicks and follow asks
- **Posts dashboard:** every post and reel with its comments, likes, and what AutoDM did there (triggers, links sent, clicks per post)
- **Comment inbox per post**, sorted into categories: asked for the link, question, collab request, product/buying, concern, feedback, about the video, emoji, spam. Filter by category and reply right from the dashboard
- **Once per person**, never replies to itself, ignores duplicate webhooks
- **Setup wizard** that ticks off each Meta step as it starts working
- **Secure by default:** encrypted tokens, signed webhooks, hashed password, rate-limited login ([details](SECURITY.md))

## Deploy to Vercel

Free, always on, with no server to manage.

1. Click **Deploy with Vercel** above. When asked:
   - `SECRET_KEY`: run `openssl rand -hex 32` and paste the result. Save it somewhere safe.
   - `CRON_SECRET`: any random value. It lets Vercel refresh your Instagram token daily.
2. After the first deploy, open the project → **Storage** → **Create Database** → **Neon** (free) → connect it to the project → **Redeploy**.
3. Open your app’s URL. Paste your `SECRET_KEY` to claim it, choose a password, and follow the **Setup** tab.

## Run on your computer

Needs Node.js 20.9 or newer. No database needed: AutoDM uses a built-in one stored in `./data`.

```bash
git clone https://github.com/shafi-vilayil2201-cyber/ig-autodm.git
```

```bash
cd ig-autodm && npm install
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

This starts AutoDM and its own Postgres at http://localhost:3000. Put it behind https (Caddy, Nginx, Cloudflare Tunnel) and set `PUBLIC_URL`.

## The Meta part

The Setup tab walks you through this with copy buttons. In short:

1. Your Instagram must be a **Business or Creator** account, added to your business portfolio in [Meta Business settings](https://business.facebook.com/settings) → Accounts → Instagram accounts, and **not linked to a Facebook Page** (see [Troubleshooting](#troubleshooting)).
2. Create an app at [developers.facebook.com/apps](https://developers.facebook.com/apps) with the use case **Manage messaging & content on Instagram**, connected to that business portfolio.
3. **App settings → Basic**: copy the **App secret** into AutoDM.
4. **Use cases → Customize → API setup with Unified login → Configure webhooks**: paste AutoDM’s callback URL and verify token, then subscribe to `comments`, `messages` and `messaging_postbacks`.
5. **Configure your app → Create new configuration → Create from template** (system-user token that never expires, with the Instagram permissions).
6. **Generate access tokens → Add account**: log in with your Instagram. This also makes it an Instagram Tester. Click **Generate token** and paste it (`EAA…`) into AutoDM.
7. In the Instagram app: **Settings and activity → Messages and story replies → Message controls → Connected tools → Allow access to messages**.

> **Older Meta apps** that still have **API setup with Instagram login** work too: use the **Instagram app secret** from that page and an Instagram token (**Generate access tokens**, starts with `IGAA`). AutoDM detects which kind of token you paste and refreshes Instagram-login tokens automatically.

**Testing:** until App Review approves the app, only accounts with a role on it count, for DMs and button taps too. In **App roles → Roles → Add people → Instagram Tester**, add your own account *and* a second account to test with, then accept each invite while logged in as that account at [instagram.com/accounts/manage_access](https://www.instagram.com/accounts/manage_access/) → **Tester invitations**.

**Going live for everyone:**
1. Add the privacy policy URL (`https://your-app/privacy`, built in).
2. Request Advanced Access in **App Review** for `instagram_basic`, `instagram_manage_comments` and `instagram_manage_messages` (older Instagram-login apps: the `instagram_business_…` versions). Meta asks for a short screen recording.
3. Switch the app to **Live**.

Every self-hosted copy needs its own Meta app. That’s how Instagram’s API works.

## Troubleshooting

**Comments work, but DMs or button taps never arrive.** Meta drops these without any error. Check in this order:

1. **The Instagram account is linked to a Facebook Page.** Meta then routes DMs through the Page, and AutoDM (which subscribes the Instagram account) never sees them. Disconnect the Page in the Instagram app (**Edit profile → Page**), then click **Re-subscribe webhooks** in AutoDM’s Setup tab.
2. **“Allow access to messages” is off.** Unlinking a Page can switch it off. The Activity tab then shows `(#200) The account owner has disabled access to Instagram Direct Messaging…`.
3. **The person messaging has no role on the app.** Until App Review, they must be an accepted Instagram Tester.
4. **Run diagnostics** in Setup → Account. It shows what Meta reports: the webhook fields your account sends (`messages` and `messaging_postbacks` should be there), the latest DM threads Meta sees, and your token’s permissions. Meta’s **Test** button next to `messages` checks that Meta can reach AutoDM at all.

**An error in the Activity tab.** AutoDM shows a hint under the common ones (message access off, 24-hour window, missing permission, expired token, rate limits).

## AI comment sorting (optional)

Emoji reactions and comments that match an automation keyword are sorted for free. To sort the rest, add an [Anthropic API key](https://console.anthropic.com/settings/keys) in **Setup → AI comment sorting**. AutoDM then uses Claude Haiku 5.5 to label each comment once and stores the label, so the same comment is never paid for twice (a fraction of a cent per hundred comments). Comments can be in any language, including romanized ones such as Manglish.

The comment text is sent to Anthropic, so list Anthropic as a service provider in your privacy policy (AutoDM's built-in `/privacy` page adds it automatically while a key is set) and in Meta's App Review data-handling answers.

## Instagram rules to know

- A comment can get **one** automatic DM, and only within 7 days.
- After that, you can only message someone who replies or taps a button. That’s what the opening-DM button is for. It’s also the only way to see follow status, so the follow gate turns the button on.
- If Instagram rejects a button message, AutoDM sends plain text with the link instead.

## Configuration

| Variable | Required | What it does |
|---|---|---|
| `SECRET_KEY` | yes | Encrypts tokens and signs logins. At least 32 characters (`openssl rand -hex 32`). |
| `DATABASE_URL` | on Vercel/Docker | Postgres connection string. Leave empty locally to use the built-in database. |
| `PUBLIC_URL` | with tunnels | Your public https address. Detected automatically on Vercel. |
| `CRON_SECRET` | no | Enables the daily token refresh on Vercel (Instagram-login tokens only; Unified login tokens don't expire). Without it, the token is refreshed while comments come in. |
| `DRY_RUN` | no | `1` fakes all Instagram calls. |
| `GRAPH_VERSION` | no | Graph API version (default `v23.0`). |
| `AI_MODEL` | no | Claude model for comment sorting (default `claude-haiku-5-5`). |

Everything else (password, Meta app secret, Instagram token, Anthropic key) is set in the dashboard and stored encrypted.

## Tech

Next.js · TypeScript · Postgres + Drizzle (PGlite locally) · Zod. See [CONTRIBUTING.md](CONTRIBUTING.md) to hack on it.

## License

[MIT](LICENSE). Not affiliated with, endorsed by or sponsored by Meta or Instagram. Use it in line with [Meta’s Platform Terms](https://developers.facebook.com/terms) and Instagram’s messaging policies.
