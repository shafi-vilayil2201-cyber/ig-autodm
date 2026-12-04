import { checkOrigin, clientIp, fail, json, rateLimit, startSession } from '@/lib/auth';
import { hashPassword, safeEqual } from '@/lib/crypto';
import { secretKey } from '@/lib/env';
import { getSetting, setSetting } from '@/lib/settings';

// First visit: claim this Rizzbox by proving you know SECRET_KEY, then choose a password.
export async function POST(req: Request) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  if (await getSetting('admin')) return fail('Already set up. Log in instead.', 409);
  if (!(await rateLimit('setup:' + clientIp(req), 10, 900))) return fail('Too many attempts. Try again in 15 minutes.', 429);
  if (!(await rateLimit('setup:all', 60, 900))) return fail('Too many attempts right now. Try again in 15 minutes.', 429);

  const { secret, password } = (await req.json().catch(() => ({}))) as { secret?: string; password?: string };
  // Accept a pasted "SECRET_KEY=..." line or a quoted value too.
  const given = (secret ?? '').trim().replace(/^SECRET_KEY\s*=\s*/, '').replace(/^["']|["']$/g, '');
  if (!given || !safeEqual(given, secretKey())) {
    return fail('That SECRET_KEY doesn’t match this server’s. Check you copied the key for this deployment, not a different one.', 403);
  }
  if (!password || password.length < 10) return fail('Use a password with at least 10 characters.');
  if (password.length > 200) return fail('That password is too long.');

  await setSetting('admin', { passwordHash: hashPassword(password), version: 1 });
  await startSession(1);
  return json({ ok: true });
}
