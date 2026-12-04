# Troubleshooting

Start with **Setup → Account → Run diagnostics**: it shows what Meta itself reports about your connection (webhook fields, recent DM threads, token permissions). The **Activity** tab shows every step Rizzbox took, with a plain-language hint under common errors.

## Comments arrive, but DMs or button taps don’t

Meta drops these silently. Check in this order:

1. **Instagram linked to a Facebook Page.** Meta then routes DMs through the Page. Disconnect it (Instagram app → Edit profile → Page), then **Re-subscribe webhooks** in Setup.
2. **“Allow access to messages” is off** (Instagram app → Settings and activity → Messages and story replies → Message controls → Connected tools). Unlinking a Page can switch it off.
3. **The sender has no role on your Meta app.** Until App Review grants Advanced Access, only accepted Instagram Testers trigger DMs.
4. In Meta’s webhook settings, click **Test** next to `messages`. If even the test doesn’t arrive, the callback URL or app secret is wrong.

## Common errors

| Error | Meaning | Fix |
|---|---|---|
| `(#200) The account owner has disabled access to Instagram Direct Messaging…` | Message access is off | Turn on “Allow access to messages” (above) |
| `…outside of allowed window` | More than 24 hours since their last message | Wait for them to message again; reply in the Instagram app |
| `(#10) … permission` | The token lacks a permission | Add it to your Meta app’s configuration, generate a new token, reconnect |
| `(#190) … expired` / `invalid OAuth` | The token no longer works | Generate a new token and reconnect |
| `(#4)` / `(#32)` / rate limit | Too many calls | It recovers by itself |
| Scheduler: `Media download failed` | Instagram couldn’t fetch the file | Use a public https link straight to the JPEG/MP4 (no login, no preview page) |
| Ice breakers not accepted | Meta rejected the messenger profile call | Check the error shown in the Automations tab; make sure `instagram_manage_messages` is granted |

## The dashboard says “SECRET_KEY doesn’t match”

Use the `SECRET_KEY` of this deployment (on Vercel the value you set when deploying; on your computer the one in `.env.local`). Vercel hides sensitive values, so use your saved copy.

## Reach and views show “–”

Insights need `instagram_manage_insights` (`instagram_business_manage_insights` on Instagram-login apps). Add it to your app, generate a new token and reconnect.
