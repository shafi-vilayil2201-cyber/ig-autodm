# Getting through Meta App Review

Without App Review, Rizzbox works only for accounts with a role on your Meta app (you and your Instagram Testers). To answer **everyone** who comments or DMs, you need **Advanced Access**. This is the path that worked for us in December 2026.

## 1. Before you start

- **Business verification** of the business portfolio that owns the app (business.facebook.com → Settings → Security Centre or Business info). Meta asks for a document with your legal business name and address. In India, a free **Udyam** (MSME) registration as a sole proprietor works. Enter the name and address *exactly* as on the document.
- **Tech Provider:** the App Review flow asks you to become one. It can’t be undone, and it requires the verification above.
- **App settings → Basic:** privacy policy URL (`https://your-app/privacy`), data-deletion URL (same page), category (Business and pages) and a 512–1024 px PNG icon with a transparent background.
- **A Website platform** (App settings → Basic → Add platform) with your app’s URL, or the reviewer-instructions step stays locked.

## 2. Pick the permissions

Request only what you use. Each one needs a screencast showing it in action. See the table in the README.

## 3. Make the test calls

Each permission needs at least one successful API call in the last 30 days, and the counter updates within 24 hours. Using Rizzbox normally does this. If a counter stays at 0, use **Graph API Explorer** with your token, for example:

```text
<IG_ID>?fields=id,username,media_count              # instagram_basic
<IG_ID>/media?fields=id,caption,comments_count       # instagram_basic
<MEDIA_ID>/comments?fields=id,text,username          # instagram_manage_comments
<IG_ID>/conversations?platform=instagram             # instagram_manage_messages
<MEDIA_ID>/insights?metric=reach,views               # instagram_manage_insights
```

(`<IG_ID>` is shown by **Run diagnostics** in Setup.)

## 4. Describe each permission

Be specific: what triggers it, what Rizzbox reads or sends, and what you never do. Example for `instagram_manage_messages`:

> After a matching comment, Rizzbox sends the commenter one private reply with a button such as “Send me the link”. When they tap it or reply, it sends the link the account owner set up. We only message people who commented on our posts or messaged us first, only within Instagram’s 24-hour window, and never send promotional or unsolicited messages.

## 5. Record one screencast (about 2 minutes)

Show the dashboard and the connected account, an automation, a comment from a test account, the public reply, the DM with the button, the tap, the link arriving, and the Activity log. Use English on screen or add captions, and never show tokens or secrets.

## 6. Data handling

- **Processors:** your host (for example Vercel), your database (for example Neon) and, if you use AI features, Anthropic.
- **Responsible entity:** your verified business.
- Answer the public-authority questions honestly.

## 7. Reviewer instructions

Give the dashboard URL and a temporary password (change it after the review), say the app isn’t offered to other businesses, and explain that DMs only work from tester accounts until approval.
