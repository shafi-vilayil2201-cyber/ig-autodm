import { fail, guard, json, startSession } from '@/lib/auth';
import { hashPassword, verifyPassword } from '@/lib/crypto';
import { getSetting, setSetting } from '@/lib/settings';

// Change password. Logs out every other browser.
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const admin = (await getSetting('admin'))!;
  const { current, next } = (await req.json().catch(() => ({}))) as { current?: string; next?: string };
  if (!current || !verifyPassword(current, admin.passwordHash)) return fail('Current password is wrong', 401);
  if (!next || next.length < 10 || next.length > 200) return fail('Use a new password with at least 10 characters.');
  const version = admin.version + 1;
  await setSetting('admin', { passwordHash: hashPassword(next), version });
  await startSession(version);
  return json({ ok: true });
}
