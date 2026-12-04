import { z } from 'zod';
import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection, getSetting, setSetting, type WelcomeSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const url = z.string().trim().max(2000).refine((u) => !u || /^https?:\/\/\S+$/i.test(u), 'Links must start with http:// or https://').default('');
const reply = { text: z.string().trim().max(640).default(''), button: z.string().trim().max(20).default(''), url };
const input = z.object({
  welcome: z.object({ enabled: z.boolean().default(false), ...reply }),
  iceBreakers: z.array(z.object({ question: z.string().trim().min(1, 'Every ice breaker needs a question').max(80), ...reply })).max(4, 'Instagram allows up to 4 ice breakers'),
});

const EMPTY: WelcomeSetting = { welcome: { enabled: false, text: '' }, iceBreakers: [] };

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return json((await getSetting('welcome')) ?? EMPTY);
}

// Saves the welcome message and ice breakers, and sends the ice breakers to Instagram.
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const r = input.safeParse(await req.json().catch(() => ({})));
  if (!r.success) return fail(r.error.issues[0]?.message || 'Invalid settings');
  if (r.data.welcome.enabled && !r.data.welcome.text) return fail('Write the welcome message, or turn it off');
  if (r.data.iceBreakers.some((b) => !b.text)) return fail('Every ice breaker needs an answer');

  const prev = await getSetting('welcome');
  const questions = r.data.iceBreakers.map((b) => b.question);
  const changed = JSON.stringify(prev?.iceBreakers.map((b) => b.question) ?? []) !== JSON.stringify(questions);
  const value: WelcomeSetting = { ...r.data, syncedAt: prev?.syncedAt, syncError: prev?.syncError };

  const conn = await getConnection();
  if (conn && (changed || prev?.syncError)) {
    try {
      await ig.setIceBreakers(conn, questions);
      value.syncedAt = new Date().toISOString();
      value.syncError = undefined;
    } catch (e) {
      value.syncError = (e as Error).message;
    }
  }
  await setSetting('welcome', value);
  return json(value);
}
