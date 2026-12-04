import { checkOrigin, clientIp, fail, json, rateLimit, startSession } from '@/lib/auth';
import { verifyPassword } from '@/lib/crypto';
import { getSetting } from '@/lib/settings';

export async function POST(req: Request) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  if (!(await rateLimit('login:' + clientIp(req), 10, 900))) return fail('Too many attempts. Try again in 15 minutes.', 429);
  // A cap across all IPs too, so rotating addresses (or spoofed proxy headers on self-hosted setups) can't brute-force it.
  if (!(await rateLimit('login:all', 60, 900))) return fail('Too many login attempts right now. Try again in 15 minutes.', 429);

  const admin = await getSetting('admin');
  if (!admin) return fail('Not set up yet', 409);
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  if (!password || password.length > 200 || !verifyPassword(password, admin.passwordHash)) return fail('Wrong password', 401);

  await startSession(admin.version);
  return json({ ok: true });
}
