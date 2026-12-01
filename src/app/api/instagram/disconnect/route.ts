import { guard, json } from '@/lib/auth';
import { deleteSetting } from '@/lib/settings';

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  await deleteSetting('instagram');
  return json({ ok: true });
}
