import { fail, guard, json, rateLimit } from '@/lib/auth';
import { listAutomations } from '@/lib/automations';
import { draftReply } from '@/lib/ai/drafts';
import { AiBudgetError, AiKeyError } from '@/lib/ai/policy';
import * as ig from '@/lib/instagram';
import { getAiKey, getConnection, getSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Drafts a public reply to one comment. Nothing is posted: the creator edits the draft and posts it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { mediaId?: string; text?: string; username?: string; category?: string };
  if (!/^[\w-]{1,64}$/.test(id) || !b.mediaId || !/^[\w-]{1,64}$/.test(b.mediaId)) return fail('Unknown comment', 404);
  if (!b.text?.trim()) return fail('This comment has no text to reply to');
  const [ai, conn, knowledge, automations] = await Promise.all([getAiKey(), getConnection(), getSetting('knowledge'), listAutomations()]);
  if (!ai) return fail('Add an Anthropic API key in Setup → AI first');
  if (!conn) return fail('Connect your Instagram account first');
  if (!(await rateLimit('draft', 60, 3600))) return fail('Too many drafts in an hour. Try again later.', 429);
  const media = await ig.getMedia(conn, b.mediaId).catch(() => ({ caption: '' }));
  try {
    const draft = await draftReply({
      comment: { id, text: b.text.slice(0, 2200), username: b.username?.slice(0, 60), category: (b.category ?? 'other').slice(0, 20) },
      post: { id: b.mediaId, caption: media.caption ?? '' },
      knowledge: knowledge?.text ?? '',
      automations,
      ai,
    });
    return json(draft);
  } catch (e) {
    if (e instanceof AiKeyError) return fail(e.message, 400);
    if (e instanceof AiBudgetError) return fail(e.message, 429);
    return fail((e as Error).message, 502);
  }
}
