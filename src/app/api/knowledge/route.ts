import { fail, guard, json } from '@/lib/auth';
import { notesFrom } from '@/lib/ai/drafts';
import { getSetting, setSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const MAX_KNOWLEDGE = 20000;

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return json((await getSetting('knowledge')) ?? { text: '', updatedAt: null });
}

// The creator's notes for AI reply drafts. Plain text; a blank line separates notes.
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (typeof text !== 'string') return fail('Write your notes first');
  if (text.length > MAX_KNOWLEDGE) return fail(`Keep your notes under ${MAX_KNOWLEDGE.toLocaleString()} characters`);
  const value = { text: text.trim(), updatedAt: new Date().toISOString() };
  await setSetting('knowledge', value);
  return json({ ...value, notes: notesFrom(value.text).length });
}
