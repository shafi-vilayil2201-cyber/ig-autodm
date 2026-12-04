import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection, getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// DM threads, newest first, with the other person and their last message.
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const [conn, me] = await Promise.all([getConnection(), getSetting('instagram')]);
  if (!conn || !me) return json({ threads: [] });
  try {
    const r = await ig.listConversations(conn);
    const mine = new Set([me.igUserId, me.appScopedId, me.username].filter(Boolean));
    const threads = (r.data ?? []).map((c) => {
      const other = c.participants?.data.find((p) => !mine.has(p.id) && !mine.has(p.username ?? ''));
      const last = c.messages?.data[0];
      return {
        id: c.id,
        updated: c.updated_time,
        user: other ? { id: other.id, username: other.username } : null,
        last: last ? { text: last.message ?? '', fromMe: !!last.from && (mine.has(last.from.id) || mine.has(last.from.username ?? '')), at: last.created_time } : null,
      };
    });
    return json({ threads });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
