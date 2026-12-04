import { fail, guard, json } from '@/lib/auth';
import { listAutomations } from '@/lib/automations';
import { AiKeyError, CATEGORIES, sortComments, type Category } from '@/lib/comments';
import * as ig from '@/lib/instagram';
import { getAiKey, getConnection, getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// The comments under one post, sorted into categories.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) return fail('Unknown post', 404);
  const [conn, me, ai, automations] = await Promise.all([getConnection(), getSetting('instagram'), getAiKey(), listAutomations()]);
  if (!conn || !me) return fail('Connect your Instagram account first');

  try {
    const [media, comments] = await Promise.all([ig.getMedia(conn, id).catch(() => ({ caption: '', permalink: undefined })), ig.listComments(conn, id)]);
    const sorted = await sortComments({ mediaId: id, caption: media.caption ?? '', comments, automations, myUsername: me.username, ai });
    const counts = Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, 0])) as Record<Category, number>;
    for (const c of sorted.comments) counts[c.category]++;
    return json({ caption: media.caption ?? '', permalink: media.permalink, ai: !!ai, unsorted: sorted.unsorted, counts, comments: sorted.comments });
  } catch (e) {
    if (e instanceof AiKeyError) return fail(e.message, 400);
    return fail((e as Error).message, 502);
  }
}
