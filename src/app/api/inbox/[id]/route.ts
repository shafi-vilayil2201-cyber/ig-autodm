import { fail, guard, json, rateLimit } from '@/lib/auth';
import { log } from '@/lib/engine';
import * as ig from '@/lib/instagram';
import { getConnection, getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const DAY = 24 * 3600 * 1000;

// One DM thread, oldest message first, plus whether Instagram's 24-hour reply window is still open.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w=-]{1,300}$/.test(id)) return fail('Unknown conversation', 404);
  const [conn, me] = await Promise.all([getConnection(), getSetting('instagram')]);
  if (!conn || !me) return fail('Connect your Instagram account first');
  try {
    const c = await ig.getConversation(conn, id);
    const mine = new Set([me.igUserId, me.appScopedId, me.username].filter(Boolean));
    const isMine = (f?: { id: string; username?: string }) => !!f && (mine.has(f.id) || mine.has(f.username ?? ''));
    const other = c.participants?.data.find((p) => !isMine(p));
    const messages = (c.messages?.data ?? [])
      .map((m) => ({ id: m.id, text: m.message ?? '', at: m.created_time, fromMe: isMine(m.from) }))
      .reverse();
    const lastFromThem = [...messages].reverse().find((m) => !m.fromMe);
    const windowOpen = !!lastFromThem && Date.now() - new Date(lastFromThem.at).getTime() < DAY;
    return json({ id: c.id, user: other ? { id: other.id, username: other.username } : null, messages, windowOpen });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}

// Reply in the thread. Instagram only allows this within 24 hours of their last message.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  await params;
  const { userId, username, text } = (await req.json().catch(() => ({}))) as { userId?: string; username?: string; text?: string };
  const t = text?.trim() ?? '';
  if (!userId || !/^[\w-]{1,64}$/.test(userId)) return fail('Unknown person');
  if (!t) return fail('Write a message first');
  if (t.length > 1000) return fail('Instagram DMs can be at most 1,000 characters');
  if (!(await rateLimit('dm', 120, 3600))) return fail('Too many messages in an hour. Try again later.', 429);
  const conn = await getConnection();
  if (!conn) return fail('Connect your Instagram account first');
  try {
    await ig.sendMessage(conn, userId, { text: t });
  } catch (e) {
    const msg = (e as Error).message;
    return fail(/24|window|outside/i.test(msg) ? 'Instagram only lets you reply within 24 hours of their last message.' : 'Instagram didn’t accept the message: ' + msg, 502);
  }
  await log('manual_dm', { username: username?.slice(0, 60), detail: t });
  return json({ ok: true });
}
