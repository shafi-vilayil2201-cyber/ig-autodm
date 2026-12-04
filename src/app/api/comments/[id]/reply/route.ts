import { fail, guard, json, rateLimit } from '@/lib/auth';
import { log } from '@/lib/engine';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

// Reply publicly to a comment from the dashboard.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) return fail('Unknown comment', 404);
  const { text, mediaId, username } = (await req.json().catch(() => ({}))) as { text?: string; mediaId?: string; username?: string };
  const t = text?.trim() ?? '';
  if (!t) return fail('Write a reply first');
  if (t.length > 2200) return fail('Instagram replies can be at most 2,200 characters');
  if (!(await rateLimit('reply', 60, 3600))) return fail('Too many replies in an hour. Try again later.', 429);
  const conn = await getConnection();
  if (!conn) return fail('Connect your Instagram account first');
  try {
    await ig.replyToComment(conn, id, t);
  } catch (e) {
    return fail('Instagram didn’t accept the reply: ' + (e as Error).message, 502);
  }
  await log('manual_reply', { username: username?.slice(0, 60), detail: t, mediaId: typeof mediaId === 'string' ? mediaId.slice(0, 64) : undefined });
  return json({ ok: true });
}
