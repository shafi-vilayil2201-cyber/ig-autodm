import { checkOrigin, endSession, json } from '@/lib/auth';

export async function POST(req: Request) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  await endSession();
  return json({ ok: true });
}
