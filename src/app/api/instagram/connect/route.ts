import { fail, guard, json } from '@/lib/auth';
import { encrypt } from '@/lib/crypto';
import { log } from '@/lib/engine';
import * as ig from '@/lib/instagram';
import { setSetting } from '@/lib/settings';

// Accepts either token type: a system-user token from Unified login (EAA…) or an Instagram-login token (IGAA…).
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  const t = token?.trim() ?? '';
  if (!t) return fail('Paste your access token');

  let found: Awaited<ReturnType<typeof ig.lookupAccount>>;
  try {
    found = await ig.lookupAccount(t);
  } catch (e) {
    return fail('Meta didn’t accept that token: ' + (e as Error).message, 400);
  }
  const { login, account } = found;
  await setSetting('instagram', { tokenEnc: encrypt(t), login, ...account, tokenRefreshedAt: new Date().toISOString() });

  let subscribed: true | string = true;
  try {
    await ig.subscribeWebhooks({ token: t, login, igId: account.igUserId });
  } catch (e) {
    subscribed = (e as Error).message;
  }
  await log('connected', { username: account.username, detail: login === 'unified' ? 'Unified login' : 'Instagram login' });
  return json({ ok: true, username: account.username, login, subscribed });
}
