import { fail, guard, json } from '@/lib/auth';
import { encrypt } from '@/lib/crypto';
import { log } from '@/lib/engine';
import * as ig from '@/lib/instagram';
import { setSetting } from '@/lib/settings';

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  const t = token?.trim() ?? '';
  if (!t) return fail('Paste your Instagram access token');

  let me: ig.Me;
  try {
    me = await ig.getMe(t);
  } catch (e) {
    return fail('Instagram didn’t accept that token: ' + (e as Error).message, 400);
  }
  await setSetting('instagram', {
    tokenEnc: encrypt(t),
    igUserId: me.user_id,
    appScopedId: me.id,
    username: me.username,
    name: me.name,
    picture: me.profile_picture_url,
    accountType: me.account_type,
    tokenRefreshedAt: new Date().toISOString(),
  });

  let subscribed: true | string = true;
  try {
    await ig.subscribeWebhooks(t);
  } catch (e) {
    subscribed = (e as Error).message;
  }
  await log('connected', { username: me.username });
  return json({ ok: true, username: me.username, subscribed });
}
