import { safeEqual } from '@/lib/crypto';
import { maybeRefreshToken, prune } from '@/lib/engine';

export const dynamic = 'force-dynamic';

// Daily housekeeping, called by Vercel Cron (see vercel.json). Requires CRON_SECRET.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') || '';
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response('Unauthorized', { status: 401 });
  await maybeRefreshToken();
  await prune();
  return Response.json({ ok: true });
}
