import { safeEqual } from '@/lib/crypto';
import { runScheduler } from '@/lib/scheduler';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Publishes due posts. Call it every 5–15 minutes from any scheduler (GitHub Actions, cron-job.org…)
// with "Authorization: Bearer <CRON_SECRET>". Self-hosted servers don't need it (see instrumentation.ts).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') || '';
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response('Unauthorized', { status: 401 });
  return Response.json({ ok: true, processed: await runScheduler() });
}
