import { fail, guard, json } from '@/lib/auth';
import { AiKeyError, checkAiKey, DEFAULT_AI_MODEL } from '@/lib/comments';
import { encrypt } from '@/lib/crypto';
import { deleteSetting, setSetting } from '@/lib/settings';

// Optional: an Anthropic API key so Claude can sort comments into categories.
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { apiKey } = (await req.json().catch(() => ({}))) as { apiKey?: string };
  const key = apiKey?.trim() ?? '';
  if (!key) return fail('Paste your Anthropic API key');
  const model = process.env.AI_MODEL || DEFAULT_AI_MODEL;
  try {
    await checkAiKey(key, model);
  } catch (e) {
    return fail((e as Error).message, e instanceof AiKeyError ? 400 : 502);
  }
  await setSetting('ai', { keyEnc: encrypt(key), model });
  return json({ ok: true, model });
}

export async function DELETE(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  await deleteSetting('ai');
  return json({ ok: true });
}
