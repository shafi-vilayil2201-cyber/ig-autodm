import { guard, json } from '@/lib/auth';
import { preview } from '@/lib/engine';

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  return json({ match: await preview(String(text ?? '').slice(0, 500)) });
}
