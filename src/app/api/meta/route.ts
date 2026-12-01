import { fail, guard, json } from '@/lib/auth';
import { saveAppSecret } from '@/lib/settings';

// Save the Instagram app secret (used to verify that webhooks really come from Meta).
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { appSecret } = (await req.json().catch(() => ({}))) as { appSecret?: string };
  const s = appSecret?.trim() ?? '';
  if (!/^[a-f0-9]{32}$/i.test(s)) return fail('That doesn’t look like an app secret (32 letters and numbers).');
  await saveAppSecret(s);
  return json({ ok: true });
}
