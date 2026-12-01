# AutoDM: Instagram comment → DM your link

Someone comments on your post or reel, and they automatically get a DM with the link you set.
It uses Instagram's official API, the same way ManyChat and SuperProfile do, so your account isn't at risk.

**What it does**
- Triggers: comments on **any post** or **specific posts/reels**, **story replies**, or **DMs**
- Match **any comment** or **keywords** (`link, guide, 🔥`), whole-word and not case-sensitive
- Optional **public reply** under the comment ("Sent you a DM 📩"), picked at random from your variations
- Optional **opening DM with a button** ("Send me the link")
- Optional **follow gate**: if they don't follow you, they're asked to follow first, then get the link
- Final DM with your message and a **link button**
- Counts triggers, links sent, **link clicks** and follow asks; activity log
- Sends **once per person** per automation, ignores your own replies, ignores duplicate webhooks
- Auto-refreshes your Instagram token so it doesn't expire

---

## 1. Run it on your computer

Needs Node.js 20.12 or newer.

```bash
cd ig-autodm
```

```bash
npm install
```

```bash
cp .env.example .env
```

Open `.env` and set `VERIFY_TOKEN` to any random text. Then:

```bash
npm start
```

Open http://localhost:3000.

Instagram has to reach your server over public HTTPS. For testing, open a tunnel in a second terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

Copy the `https://….trycloudflare.com` address into `PUBLIC_URL` in `.env` and restart `npm start`.
(The quick-tunnel address changes each time. For a permanent setup, see step 5.)

## 2. Create the Meta app (one time, about 15 minutes)

You need an Instagram **Professional** account (Business or Creator). Switch in the Instagram app: Settings → Account type and tools.

1. Go to https://developers.facebook.com/apps → **Create app**.
2. Use case: **Manage messaging & content on Instagram**. Finish creating the app.
3. Open **Instagram → API setup with Instagram login**.
4. Copy the **Instagram app secret** into `APP_SECRET` in `.env`, then restart the server.
5. Under **Generate access tokens**, click **Add account**, log in to your Instagram account, then **Generate token**. Copy the token (starts with `IGAA`).
6. In the dashboard, go to **Settings**, paste the token and click **Connect**.
7. Back in Meta, under **Configure webhooks**:
   - Callback URL: `https://YOUR-PUBLIC-URL/webhook` (the Settings page shows it with a Copy button)
   - Verify token: the same `VERIFY_TOKEN` from `.env`
   - Click **Verify and save**, then **Subscribe** to `comments`, `messages` and `messaging_postbacks`.
8. On your phone, in the Instagram app: **Settings → Messages and story replies → Message controls → Connected tools → Allow access to messages: ON**. Without this, DMs fail.

## 3. Create your automation

**Automations → New automation**: pick the trigger and keywords, write the messages, paste your link and save.
The phone on the right shows exactly what people will see.

## 4. Test it

While the Meta app is in **Development mode**, only Instagram accounts added to the app can trigger it:
Meta Dashboard → **App roles → Roles → Add people → Instagram Testers**, add a second Instagram account, then accept the invite in that account (Instagram → Settings → Website permissions → Apps and websites → Tester invites).

Comment your keyword from that account. The DM should arrive within a few seconds. Check the **Activity** tab if it doesn't.

## 5. Go live for everyone

Instagram only sends comments from the public once the app is **Live** with **Advanced Access**:

1. Make sure your server runs 24/7 on a permanent HTTPS address (see Hosting below).
2. App settings → Basic: add the **Privacy policy URL**: `https://YOUR-PUBLIC-URL/privacy` (built in).
3. **App Review → Permissions and features**: request Advanced Access for
   `instagram_business_basic`, `instagram_business_manage_comments`, `instagram_business_manage_messages`.
   Meta asks for a short screen recording: comment on a post, then show the DM arriving and the dashboard.
   It may also ask for **Business Verification**.
4. Once approved, switch the app to **Live**.

## Hosting (so it runs when your laptop is off)

Any Node host works: Render, Railway, Fly.io or a small VPS.
- Start command: `npm start`
- Set the same variables as `.env` in the host's settings. `PUBLIC_URL` is the host's https address.
- **Set `ADMIN_PASSWORD`**, otherwise anyone can open your dashboard.
- Give it a **persistent disk** and point `DATA_DIR` at it. Automations and stats live in `data/db.json`, so without a disk they are lost on every redeploy.

## Instagram rules to know

- A comment can get **one** automatic DM ("private reply"), and only within 7 days of the comment.
- After that, you can only message the person if they reply or tap a button. That's why the opening-DM button exists. It's also the only way to check follow status, so the follow gate turns the button on.
- If Instagram rejects a button message, the app falls back to plain text with the link written out.
- Very large bursts are processed one at a time, so a viral post may take a little while to work through.

## Test without Instagram

```bash
npm test
```

This runs the whole flow (comment → public reply → button → follow gate → link → click tracking) against a fake Instagram.
To click through the dashboard with fake data, set `DRY_RUN=1` in `.env`, set `IG_ACCESS_TOKEN` to anything, and start it.

## Files

| File | What it is |
|---|---|
| `src/server.js` | Web server, webhook endpoint, dashboard API |
| `src/automation.js` | The rules: what to send, when |
| `src/instagram.js` | Instagram API calls |
| `src/store.js` | Saves everything to `data/db.json` |
| `public/` | The dashboard |

## Contributing

Issues and pull requests are welcome. Please run `npm test` before opening a pull request.

## License

[MIT](LICENSE). This project is not affiliated with, endorsed by or sponsored by Meta or Instagram.
Use it in line with [Meta's Platform Terms](https://developers.facebook.com/terms) and Instagram's messaging policies.
