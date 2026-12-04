import { fail, guard, json, rateLimit } from '@/lib/auth';
import { listAutomations } from '@/lib/automations';
import { AiBudgetError, AiKeyError, sortComments, summarizePost } from '@/lib/comments';
import * as ig from '@/lib/instagram';
import { getAiKey, getConnection, getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// "What people keep asking" under one post. Needs the optional Anthropic key.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) return fail('Unknown post', 404);
  const [conn, me, ai, automations] = await Promise.all([getConnection(), getSetting('instagram'), getAiKey(), listAutomations()]);
  if (!conn || !me) return fail('Connect your Instagram account first');
  if (!ai) return fail('Add an Anthropic API key in Setup → AI comment sorting first');
  if (!(await rateLimit('summary', 60, 3600))) return fail('Too many summaries in an hour. Try again later.', 429);
  try {
    const [media, comments] = await Promise.all([ig.getMedia(conn, id).catch(() => ({ caption: '' })), ig.listComments(conn, id)]);
    const sorted = await sortComments({ mediaId: id, caption: media.caption ?? '', comments, automations, myUsername: me.username, ai });
    return json(await summarizePost({ mediaId: id, caption: media.caption ?? '', comments: sorted.comments, ai }));
  } catch (e) {
    if (e instanceof AiKeyError) return fail(e.message, 400);
    if (e instanceof AiBudgetError) return fail(e.message, 429);
    return fail((e as Error).message, 502);
  }
}
