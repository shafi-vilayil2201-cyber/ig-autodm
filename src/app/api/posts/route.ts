import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { statsByPost } from '@/lib/postStats';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// Your posts and reels, with comment counts and what Rizzbox did on each.
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const conn = await getConnection();
  if (!conn) return json({ posts: [] });
  try {
    const [media, stats] = await Promise.all([ig.listMedia(conn), statsByPost()]);
    const empty = { triggered: 0, linksSent: 0, clicks: 0 };
    return json({ posts: (media.data ?? []).map((m) => ({ ...m, stats: stats[m.id] ?? empty })) });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
